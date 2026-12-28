import Foundation
import Metal
import simd

struct TileKey: Hashable, Sendable {
    let z, x, y: Int
    init(_ z: Int, _ x: Int, _ y: Int) { self.z = z; self.x = x; self.y = y }
    init?(_ s: Substring) { let p = s.split(separator: "/").compactMap { Int($0) }; guard p.count == 3 else { return nil }; self.init(p[0], p[1], p[2]) }
    /// The tile whose heights this one is drawn from: the ground itself is stored down to level 7.
    var land: TileKey { let k = max(z - 7, 0); return TileKey(z - k, x >> k, y >> k) }
    func child(_ q: Int) -> TileKey { TileKey(z + 1, 2 * x + (q & 1), 2 * y + (q >> 1)) }
}

struct TileU { var origin: SIMD2<Float>, size: Float, skirt: Float, quads = SIMD4<Float>(repeating: 0), come: Float = 1, pad = SIMD3<Float>(repeating: 0) }

/// Today's photo on the 3D ground, as squares that split into four sharper ones the closer they are.
/// Level 0 is 82 km across; level 8 is 320 m, at 1.25 m a dot. The files are the website's own (tpk_naip).
final class Tiles {
    private struct Manifest: Decodable { struct Fine: Decodable { let skip: [String] }; let tiles: [String: [Float]]; let s0: Float; let x0, y1: Double; let fine: Fine }
    final class Tile { var heights: MTLBuffer?, photo: MTLTexture?, inside = false, used = 0, asked = false, failed = -100.0, at = 0.0; var ready: Bool { photo != nil } }
    struct Draw { let tile: Tile, u: TileU, whole: Bool }
    struct Built: @unchecked Sendable { let heights: MTLBuffer, photo: MTLTexture, inside: Bool }

    static let last = 8, n = 65
    private let device: MTLDevice, queue: MTLCommandQueue, county: County, mask: Bitmap
    private let range: [TileKey: SIMD2<Float>], open: Set<TileKey>, side: Float, west: Float, north: Float
    private var tiles: [TileKey: Tile] = [:], frame = 0, loading = 0, wanted: [(px: Float, key: TileKey)] = []
    private let photos = Sheets<Bitmap>(most: 3), lands = Sheets<Bitmap>(most: 6)
    private(set) var draws: [Draw] = [], busy = true, covered = false
    var count: Int { tiles.count }
    var most = 260 // about 100 MB

    init(_ d: MTLDevice, _ q: MTLCommandQueue, _ c: County, mask m: Bitmap) throws {
        device = d; queue = q; county = c; mask = m
        let man = try JSONDecoder().decode(Manifest.self, from: Files.bundled("manifest.json"))
        var r: [TileKey: SIMD2<Float>] = [:]; for (k, v) in man.tiles { if let k = TileKey(k[...]) { r[k] = SIMD2(v[0], v[1]) } }
        range = r; open = Set(man.fine.skip.compactMap { TileKey($0[...]) }); side = man.s0
        west = Float(man.x0 - c.meta.x0) - c.width / 2; north = Float(c.meta.y1 - man.y1) - c.depth / 2
    }

    private func has(_ k: TileKey) -> Bool { k.z > 7 ? range[k.land] != nil && !open.contains(k.land) : range[k] != nil }
    private func size(_ z: Int) -> Float { side / Float(1 << z) }
    private func corner(_ k: TileKey) -> SIMD2<Float> { let s = size(k.z); return SIMD2(west + Float(k.x) * s, north + Float(k.y) * s) }

    // MARK: choosing what to draw
    private var eye = SIMD3<Float>(), planes: [SIMD4<Float>] = [], focal: Float = 1, now = 0.0, fading = false

    /// focal: how many screen dots wide a thing one metre across looks from one metre away.
    func update(matrix m: simd_float4x4, eye e: SIMD3<Float>, focal f: Float, now t: Double) {
        frame += 1; eye = e; focal = f; now = t; wanted.removeAll(keepingCapacity: true); draws.removeAll(keepingCapacity: true); fading = false
        let r = m.transpose.columns; planes = [r.3 + r.0, r.3 - r.0, r.3 + r.1, r.3 - r.1].map { $0 / length(SIMD3($0.x, $0.y, $0.z)) }
        covered = visit(TileKey(0, 0, 0), over: false) >= 1
        wanted.sort { $0.px > $1.px }
        for w in wanted where loading < 8 { load(w.key) }
        busy = loading > 0 || fading
        if tiles.count > most {
            let old = tiles.filter { $0.key.z > 3 && $0.value.ready && frame - $0.value.used > 30 }.sorted { $0.value.used < $1.value.used }
            for (k, _) in old.prefix(tiles.count - most * 4 / 5) { tiles[k] = nil }
        }
    }

    /// Draws a tile or the sharper ones in it, and says how much of its square is covered, 0 to 1.
    /// A sharper tile dissolves in over the coarser one; while any is missing, the coarser one fills only that quarter.
    private func visit(_ k: TileKey, over: Bool) -> Float {
        guard has(k), let r = range[k.land] else { return 1 }
        let s = size(k.z), c = corner(k), fall = County.drop(max(abs(c.x), abs(c.x + s)), max(abs(c.y), abs(c.y + s)))
        let lo = SIMD3(c.x, r.x - s / 30 - fall, c.y), hi = SIMD3(c.x + s, r.y, c.y + s)
        for p in planes { let far = SIMD3(p.x > 0 ? hi.x : lo.x, p.y > 0 ? hi.y : lo.y, p.z > 0 ? hi.z : lo.z); if dot(SIMD3(p.x, p.y, p.z), far) + p.w < 0 { return 1 } }
        let px = s * focal / max(length(eye - simd_clamp(eye, lo, hi)), 1)
        let t: Tile; if let q = tiles[k] { t = q } else { t = Tile(); tiles[k] = t }
        t.used = frame; if !t.ready && !t.asked && now - t.failed > 5 { wanted.append((px, k)) }
        if t.ready && t.at == 0 { t.at = over ? now : -1 }
        let come: Float = !t.ready ? 0 : t.at < 0 ? 1 : min(1, Float((now - t.at) / 0.25)); if come < 1 && t.ready { fading = true }
        var quads = SIMD4<Float>(repeating: 0)
        if px > 256 && k.z < Tiles.last {
            let start = draws.count; var whole = true, any = false
            for q in 0..<4 { let kid = k.child(q); if has(kid) { any = true }
                if t.ready && come < 1 { whole = false; continue } // this one finishes coming in first
                quads[q] = visit(kid, over: t.ready); if quads[q] < 1 { whole = false } }
            if any {
                if whole { return 1 }
                if !t.ready { draws.removeSubrange(start...); return 0 }
            } else { quads = .zero }
        }
        guard t.ready else { return 0 }
        draws.append(Draw(tile: t, u: TileU(origin: c, size: s, skirt: max(4, s / 30), quads: quads, come: come), whole: t.inside && come >= 1 && quads == .zero))
        return come
    }

    // MARK: loading
    private func load(_ k: TileKey) {
        guard let t = tiles[k] else { return }
        t.asked = true; loading += 1
        Task.detached(priority: .userInitiated) { [self] in
            let b = try? await build(k)
            await MainActor.run { loading -= 1; t.asked = false
                if let b { t.heights = b.heights; t.photo = b.photo; t.inside = b.inside } else { t.failed = CACurrentMediaTimeNow() } }
        }
    }

    private func build(_ k: TileKey) async throws -> Built {
        let l = k.land, sh = max(l.z - 3, 0), landName = l.z <= 3 ? "h_t_\(l.z).webp" : "h_3_\(l.x >> sh)_\(l.y >> sh)_\(l.z).webp"
        let photoName = k.z <= 3 ? "p_t_\(k.z).webp" : "f_\(k.z)_\(k.x >> 3)_\(k.y >> 3).avif"
        async let landA = lands.get(landName) { try Bitmap(await Files.tile(landName)) }
        async let photoA = photos.get(photoName) { try Bitmap(await Files.tile(photoName)) }
        let (land, photo) = try await (landA, photoA)
        let px = k.z <= 3 ? k.x : k.x & 7, py = k.z <= 3 ? k.y : k.y & 7
        guard (px + 1) * 256 <= photo.w, (py + 1) * 256 <= photo.h else { throw CocoaError(.fileReadCorruptFile) }

        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm_srgb, width: 256, height: 256, mipmapped: true); d.storageMode = .shared; d.usage = .shaderRead
        guard let tex = device.makeTexture(descriptor: d), let cb = queue.makeCommandBuffer(), let blit = cb.makeBlitCommandEncoder() else { throw CocoaError(.fileReadTooLarge) }
        tex.replace(region: MTLRegionMake2D(0, 0, 256, 256), mipmapLevel: 0, withBytes: photo.bytes + (py * 256 * photo.w + px * 256) * 4, bytesPerRow: photo.row)
        blit.generateMipmaps(for: tex); blit.endEncoding(); cb.commit()

        let n = Tiles.n, p = land.bytes.assumingMemoryBound(to: UInt8.self), across = land.w / n, down = land.h / n
        let cx = l.z <= 3 ? l.x : l.x - ((l.x >> sh) << sh), cy = l.z <= 3 ? l.y : l.y - ((l.y >> sh) << sh)
        // heights by grid point from the tile's corner; a point past the edge comes from the tile beside it in the same sheet
        func stored(_ i: Int, _ j: Int) -> Float? {
            var i = i, j = j, a = cx, b = cy
            if i < 0 { i += n - 1; a -= 1 } else if i >= n { i -= n - 1; a += 1 }
            if j < 0 { j += n - 1; b -= 1 } else if j >= n { j -= n - 1; b += 1 }
            guard a >= 0, b >= 0, a < across, b < down, has(TileKey(l.z, l.x - cx + a, l.y - cy + b)) else { return nil }
            let o = ((b * n + j) * land.w + a * n + i) * 4; return Float(Int(p[o]) * 256 + Int(p[o + 1])) / 50 - 60
        }
        let m = n + 4; var base = [Float](repeating: 0, count: m * m) // two points past each edge
        for j in -2..<(n + 2) { for i in -2..<(n + 2) {
            base[(j + 2) * m + i + 2] = stored(i, j) ?? stored(min(max(i, 0), n - 1), min(max(j, 0), n - 1))! } }
        let e = n + 2; var h = [Float](repeating: 0, count: e * e) // one point past each edge
        if k.z <= 7 { for j in 0..<e { for i in 0..<e { h[j * e + i] = base[(j + 1) * m + i + 1] } } }
        else { // level 8: a smooth surface (Catmull-Rom) through the stored heights, at twice the points
            let sx = (k.x & 1) * 32, sy = (k.y & 1) * 32
            func curve(_ a: Float, _ b: Float, _ c: Float, _ d: Float) -> Float { (9 * (b + c) - a - d) / 16 }
            var rows = [Float](repeating: 0, count: m * e)
            for j in 0..<m { for i in 0..<e { let u = i - 1, o = j * m + 2 + sx + (u >> 1); rows[j * e + i] = u & 1 == 0 ? base[o] : curve(base[o - 1], base[o], base[o + 1], base[min(o + 2, j * m + m - 1)]) } }
            for j in 0..<e { let v = j - 1, r = 2 + sy + (v >> 1); for i in 0..<e { h[j * e + i] = v & 1 == 0 ? rows[r * e + i] : curve(rows[(r - 1) * e + i], rows[r * e + i], rows[(r + 1) * e + i], rows[min(r + 2, m - 1) * e + i]) } }
        }
        struct V { var h: Float, x: Int16, z: Int16 }
        guard let buf = device.makeBuffer(length: n * n * 8, options: .storageModeShared) else { throw CocoaError(.fileReadTooLarge) }
        let v = buf.contents().assumingMemoryBound(to: V.self), step = size(k.z) / Float(n - 1)
        for j in 0..<n { for i in 0..<n { let o = (j + 1) * e + i + 1
            let nn = normalize(SIMD3((h[o - 1] - h[o + 1]) / (2 * step), 1, (h[o - e] - h[o + e]) / (2 * step)))
            v[j * n + i] = V(h: h[o], x: Int16(nn.x * 32767), z: Int16(nn.z * 32767)) } }

        // wholly in the county? Then it is drawn without looking at the county line dot by dot
        let c = corner(k), s = size(k.z), q = mask.bytes.assumingMemoryBound(to: UInt8.self); var inside = true
        let x0 = Int((c.x / county.width + 0.5) * Float(mask.w)) - 1, x1 = Int(((c.x + s) / county.width + 0.5) * Float(mask.w)) + 1, y0 = Int((c.y / county.depth + 0.5) * Float(mask.h)) - 1, y1 = Int(((c.y + s) / county.depth + 0.5) * Float(mask.h)) + 1
        if x0 < 0 || y0 < 0 || x1 >= mask.w || y1 >= mask.h { inside = false }
        else { scan: for y in y0...y1 { for x in x0...x1 where q[y * mask.w + x] < 250 { inside = false; break scan } } }
        return Built(heights: buf, photo: tex, inside: inside)
    }

    /// Lets go of what can be fetched again.
    func trim(_ hard: Bool) {
        Task { await photos.clear(); await lands.clear() }
        if hard { for (k, t) in tiles where t.ready && t.used < frame && k.z > 3 { tiles[k] = nil } }
    }
}

func CACurrentMediaTimeNow() -> Double { ProcessInfo.processInfo.systemUptime }
