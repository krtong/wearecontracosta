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

struct TileU { var origin: SIMD2<Float>, size: Float, skirt: Float, quads = SIMD4<Float>(repeating: 0), come: Float = 1, level: Float = 1, far: Float = 0, ink: Float = 0, keep = SIMD2<Float>(0, 1), rim: Float = 0, pad: Float = 0 }

/// One finished square of another map, such as an old year.
struct GroundTile: Sendable {
    var rgba: [UInt8]      // 256 x 256, top row first, not multiplied by alpha; alpha says where water is
    var heights: [Float]   // 67 x 67 metres: the tile's 65 x 65 and one point past each edge
    var ink: [UInt8]?      // lines laid over the picture, same size, multiplied by their alpha
    var far = false        // light from hist_light.jpg, for ground too coarse to show the hills
    var level: Float = 1   // the light on level ground
}
/// Another map on the same squares as today's. A new group of years is a new source.
protocol GroundSource: AnyObject, Sendable {
    var last: Int { get }
    func has(_ k: TileKey) -> Bool
    func range(_ k: TileKey) -> SIMD2<Float>   // lowest and highest ground in it
    func make(_ k: TileKey) async throws -> GroundTile
}

/// A map on the 3D ground (today's photo, or a source's), as squares that split into four sharper ones the closer they are.
/// Level 0 is 82 km across; level 8 is 320 m, at 1.25 m a dot. The files are the website's own (tpk_naip).
final class Tiles {
    private struct Manifest: Decodable { struct Fine: Decodable { let skip: [String] }; let tiles: [String: [Float]]; let s0: Float; let x0, y1: Double; let fine: Fine }
    final class Tile { var heights: MTLBuffer?, slopes: MTLTexture?, photo: MTLTexture?, ink: MTLTexture?, far = false, level: Float = 1, inside = false, used = 0, asked = false, failed = -100.0, at = 0.0; var ready: Bool { photo != nil } }
    struct Draw { let tile: Tile, u: TileU, whole, fine: Bool } // fine: big enough on screen to need every point of its ground
    struct Built: @unchecked Sendable { let heights: MTLBuffer, slopes: MTLTexture, photo: MTLTexture, inside: Bool; var ink: MTLTexture? = nil, far = false, level: Float = 1 }

    static let n = 65
    let source: GroundSource?, last: Int
    private let device: MTLDevice, queue: MTLCommandQueue, county: County, mask: Bitmap
    private let range: [TileKey: SIMD2<Float>], open: Set<TileKey>, side: Float, west: Float, north: Float
    private var tiles: [TileKey: Tile] = [:], frame = 0, loading = 0, wanted: [(px: Float, key: TileKey)] = []
    private let photos = Sheets<Bitmap>(most: 2), lands = Sheets<Bitmap>(most: 6)
    private(set) var draws: [Draw] = [], busy = true, covered = false
    var count: Int { ready }
    private var ready = 0, sheets: [String: Int] = [:] // sheets: the pictures being cut up right now, and into how many squares
    var most = 260 // about 100 MB

    init(_ d: MTLDevice, _ q: MTLCommandQueue, _ c: County, mask m: Bitmap) throws {
        device = d; queue = q; county = c; mask = m; source = nil; last = 8
        let man = try JSONDecoder().decode(Manifest.self, from: Files.bundled("manifest.json"))
        var r: [TileKey: SIMD2<Float>] = [:]; for (k, v) in man.tiles { if let k = TileKey(k[...]) { r[k] = SIMD2(v[0], v[1]) } }
        range = r; open = Set(man.fine.skip.compactMap { TileKey($0[...]) }); side = man.s0
        west = Float(man.x0 - c.meta.x0) - c.width / 2; north = Float(c.meta.y1 - man.y1) - c.depth / 2
    }

    /// The same squares, filled by another map.
    init(_ t: Tiles, source s: GroundSource) {
        device = t.device; queue = t.queue; county = t.county; mask = t.mask; range = t.range; open = t.open; side = t.side; west = t.west; north = t.north; source = s; last = s.last; most = t.most
    }

    private func has(_ k: TileKey) -> Bool { if let source { return source.has(k) }; return k.z > 7 ? range[k.land] != nil && !open.contains(k.land) : range[k] != nil }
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
        for w in wanted where loading < 8 && (source != nil || sheets.count < 2 || sheets[sheet(w.key)] != nil) { load(w.key) } // squares cut from the same picture together: each unpacked picture is 17 MB
        busy = loading > 0 || fading
        if frame % 60 == 0 { for (k, t) in tiles where !t.ready && !t.asked && frame - t.used > 60 { tiles[k] = nil } } // passed by before they were fetched
        ready = tiles.values.reduce(0) { $0 + ($1.ready ? 1 : 0) }
        if ready > most {
            let old = tiles.filter { $0.key.z > 3 && $0.value.ready && frame - $0.value.used > 30 }.sorted { $0.value.used < $1.value.used }
            for (k, _) in old.prefix(ready - most * 4 / 5) { tiles[k] = nil }
        }
    }

    /// Draws a tile or the sharper ones in it, and says how much of its square is covered, 0 to 1.
    /// A sharper tile dissolves in over the coarser one; while any is missing, the coarser one fills only that quarter.
    private func visit(_ k: TileKey, over: Bool) -> Float {
        guard has(k), let r = source?.range(k) ?? range[k.land] else { return 1 }
        let s = size(k.z), c = corner(k), fall = County.drop(max(abs(c.x), abs(c.x + s)), max(abs(c.y), abs(c.y + s)))
        let lo = SIMD3(c.x, r.x - s / 30 - fall, c.y), hi = SIMD3(c.x + s, r.y, c.y + s)
        for p in planes { let far = SIMD3(p.x > 0 ? hi.x : lo.x, p.y > 0 ? hi.y : lo.y, p.z > 0 ? hi.z : lo.z); if dot(SIMD3(p.x, p.y, p.z), far) + p.w < 0 { return 1 } }
        let px = s * focal / max(length(eye - simd_clamp(eye, lo, hi)), 1)
        let t: Tile; if let q = tiles[k] { t = q } else { t = Tile(); tiles[k] = t }
        t.used = frame; if !t.ready && !t.asked && now - t.failed > 5 { wanted.append((px, k)) }
        if t.ready && t.at == 0 { t.at = over ? now : -1 }
        let come: Float = !t.ready ? 0 : t.at < 0 ? 1 : min(1, Float((now - t.at) / 0.25)); if come < 1 && t.ready { fading = true }
        var quads = SIMD4<Float>(repeating: 0)
        if px > 256 && k.z < last {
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
        draws.append(Draw(tile: t, u: TileU(origin: c, size: s, skirt: max(4, s / 30), quads: quads, come: come, level: t.level, far: t.far ? 1 : 0, ink: t.ink == nil ? 0 : 1, rim: source == nil ? 1 : 0), whole: t.inside && come >= 1 && quads == .zero, fine: px > 600))
        return come
    }

    // MARK: loading
    private func load(_ k: TileKey) {
        guard let t = tiles[k] else { return }
        t.asked = true; loading += 1; let from = sheet(k); sheets[from, default: 0] += 1
        Task.detached(priority: .userInitiated) { [self] in
            let b = try? await build(k)
            await MainActor.run { loading -= 1; t.asked = false; sheets[from, default: 1] -= 1; if sheets[from] == 0 { sheets[from] = nil }
                if let b { t.heights = b.heights; t.slopes = b.slopes; t.photo = b.photo; t.ink = b.ink; t.far = b.far; t.level = b.level; t.inside = b.inside } else { t.failed = CACurrentMediaTimeNow() } }
        }
    }

    /// The file its photo is cut from (another map's squares come one by one, so there it only stands for the square's surroundings).
    private func sheet(_ k: TileKey) -> String { k.z <= 3 ? "p_t_\(k.z).webp" : "f_\(k.z)_\(k.x >> 3)_\(k.y >> 3).avif" }

    private func picture(_ bytes: UnsafeRawPointer, row: Int, side n: Int = 256) throws -> MTLTexture {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm_srgb, width: n, height: n, mipmapped: true); d.storageMode = .shared; d.usage = .shaderRead
        guard let tex = device.makeTexture(descriptor: d), let cb = queue.makeCommandBuffer(), let blit = cb.makeBlitCommandEncoder() else { throw CocoaError(.fileReadTooLarge) }
        tex.replace(region: MTLRegionMake2D(0, 0, n, n), mipmapLevel: 0, withBytes: bytes, bytesPerRow: row); blit.generateMipmaps(for: tex); blit.endEncoding(); cb.commit(); return tex
    }

    private func build(_ k: TileKey) async throws -> Built {
        if let source {
            let t = try await source.make(k); guard t.rgba.count == 256 * 256 * 4, t.heights.count == 67 * 67, t.ink.map({ $0.count == 256 * 256 * 4 }) ?? true else { throw CocoaError(.fileReadCorruptFile) }
            let g = try shape(t.heights, k)
            return Built(heights: g.0, slopes: g.1, photo: try picture(t.rgba, row: 1024), inside: inside(k), ink: try t.ink.map { try picture($0, row: 1024) }, far: t.far, level: t.level)
        }
        let l = k.land, sh = max(l.z - 3, 0), landName = l.z <= 3 ? "h_t_\(l.z).webp" : "h_3_\(l.x >> sh)_\(l.y >> sh)_\(l.z).webp"
        let photoName = sheet(k)
        async let landA = lands.get(landName) { let d = try await Files.tile(landName); return try autoreleasepool { try Bitmap(d) } }
        async let photoA = photos.get(photoName) { let d = try await Files.tile(photoName); return try autoreleasepool { try Bitmap(d) } }
        let (land, photo) = try await (landA, photoA)
        let px = k.z <= 3 ? k.x : k.x & 7, py = k.z <= 3 ? k.y : k.y & 7
        guard (px + 1) * 256 <= photo.w, (py + 1) * 256 <= photo.h else { throw CocoaError(.fileReadCorruptFile) }
        // its 256 x 256 dots and one more past each edge, from the squares beside it in the same picture
        var cut = [UInt32](repeating: 0, count: 258 * 258); let dots = photo.bytes.assumingMemoryBound(to: UInt32.self)
        for j in 0..<258 { let y = min(max(py * 256 + j - 1, 0), photo.h - 1) * photo.w
            for i in 0..<258 { cut[j * 258 + i] = dots[y + min(max(px * 256 + i - 1, 0), photo.w - 1)] } }
        for i in 0..<258 { // no picture there (black)? then its own edge again
            if cut[i] & 0xffffff == 0 { cut[i] = cut[258 + i] }; if cut[257 * 258 + i] & 0xffffff == 0 { cut[257 * 258 + i] = cut[256 * 258 + i] }
            if cut[i * 258] & 0xffffff == 0 { cut[i * 258] = cut[i * 258 + 1] }; if cut[i * 258 + 257] & 0xffffff == 0 { cut[i * 258 + 257] = cut[i * 258 + 256] } }
        let tex = try cut.withUnsafeBytes { try picture($0.baseAddress!, row: 258 * 4, side: 258) }

        let n = Tiles.n, p = land.bytes.assumingMemoryBound(to: UInt8.self), across = land.w / n, down = land.h / n
        let cx = l.z <= 3 ? l.x : l.x - ((l.x >> sh) << sh), cy = l.z <= 3 ? l.y : l.y - ((l.y >> sh) << sh)
        guard cx < across, cy < down, has(l) else { throw CocoaError(.fileReadCorruptFile) }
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
        let g = try shape(h, k); return Built(heights: g.0, slopes: g.1, photo: tex, inside: inside(k))
    }

    /// The heights the graphics chip draws and the slope at each point, from heights that reach one point past each edge.
    private func shape(_ h: [Float], _ k: TileKey) throws -> (MTLBuffer, MTLTexture) {
        let n = Tiles.n, e = n + 2, d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rg16Snorm, width: n, height: n, mipmapped: false); d.storageMode = .shared; d.usage = .shaderRead
        guard let buf = device.makeBuffer(length: n * n * 4, options: .storageModeShared), let tex = device.makeTexture(descriptor: d) else { throw CocoaError(.fileReadTooLarge) }
        let v = buf.contents().assumingMemoryBound(to: Float.self), step = size(k.z) / Float(n - 1); var slopes = [SIMD2<Int16>](repeating: .zero, count: n * n)
        for j in 0..<n { for i in 0..<n { let o = (j + 1) * e + i + 1
            let nn = normalize(SIMD3((h[o - 1] - h[o + 1]) / (2 * step), 1, (h[o - e] - h[o + e]) / (2 * step)))
            v[j * n + i] = h[o]; slopes[j * n + i] = SIMD2(Int16(nn.x * 32767), Int16(nn.z * 32767)) } }
        tex.replace(region: MTLRegionMake2D(0, 0, n, n), mipmapLevel: 0, withBytes: slopes, bytesPerRow: n * 4); return (buf, tex)
    }

    /// Wholly in the county? Then it is drawn without looking at the county line dot by dot.
    private func inside(_ k: TileKey) -> Bool {
        let c = corner(k), s = size(k.z), q = mask.bytes.assumingMemoryBound(to: UInt8.self); var inside = true
        let x0 = Int((c.x / county.width + 0.5) * Float(mask.w)) - 1, x1 = Int(((c.x + s) / county.width + 0.5) * Float(mask.w)) + 1, y0 = Int((c.y / county.depth + 0.5) * Float(mask.h)) - 1, y1 = Int(((c.y + s) / county.depth + 0.5) * Float(mask.h)) + 1
        if x0 < 0 || y0 < 0 || x1 >= mask.w || y1 >= mask.h { inside = false }
        else { scan: for y in y0...y1 { for x in x0...x1 where q[y * mask.w + x] < 250 { inside = false; break scan } } }
        return inside
    }

    /// Lets go of what can be fetched again.
    func trim(_ hard: Bool) {
        Task { await photos.clear(); await lands.clear() }
        if hard { for (k, t) in tiles where t.ready && t.used < frame && k.z > 3 { tiles[k] = nil } }
    }
    /// Off the screen: only the far views are kept.
    func rest() { trim(false); for (k, t) in tiles where t.ready && k.z > 4 { tiles[k] = nil }; draws = []; busy = true }
}

func CACurrentMediaTimeNow() -> Double { ProcessInfo.processInfo.systemUptime }
