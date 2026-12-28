import Foundation
import CoreGraphics
import ImageIO
import simd

/// An unpacked picture that keeps its alpha: four bytes a dot, top row first, colors multiplied by alpha.
final class Clear: @unchecked Sendable {
    let w, h: Int, bytes: UnsafeMutablePointer<UInt8>
    init(_ d: Data) throws {
        guard let s = CGImageSourceCreateWithData(d as CFData, [kCGImageSourceShouldCache: false] as CFDictionary), let im = CGImageSourceCreateImageAtIndex(s, 0, [kCGImageSourceShouldCache: false] as CFDictionary) else { throw CocoaError(.fileReadCorruptFile) }
        w = im.width; h = im.height; bytes = .allocate(capacity: w * h * 4); bytes.initialize(repeating: 0, count: w * h * 4)
        let space = im.colorSpace?.model == .rgb ? im.colorSpace! : CGColorSpaceCreateDeviceRGB() // its own color space, so the stored colors are not converted
        guard let c = CGContext(data: bytes, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { bytes.deallocate(); throw CocoaError(.fileReadCorruptFile) }
        c.interpolationQuality = .none; c.setBlendMode(.copy); c.draw(im, in: CGRect(x: 0, y: 0, width: w, height: h))
    }
    deinit { bytes.deallocate() }
}

/// The website's old maps (hist/): the ground before the first survey, the USGS maps from 1899 on, and two older aerial photos.
/// hist/catalog.json lists them; each comes as squares on the same grid as today's photo, 8 x 8 to a file.
final class OldMaps: @unchecked Sendable {
    struct Layer: Decodable { let id, kind: String, y: Double, ownShade: Bool?; var index = 0; enum CodingKeys: CodingKey { case id, kind, y, ownShade } }
    private struct Catalog: Decodable {
        struct Relief: Decodable { let step, overviewStep, unitsPerMeter: Float, samples, overviewRows: Int, bounds: [String: [Float]] }
        let v: Int, levels, deep: Int, layers: [Layer], atl, d5, d6: [String], aliases, revisions: [String: String], relief: Relief }
    private struct Manifest: Decodable { let tiles: [String: [Float]], s0: Double, x0, y1: Double }
    static let shared: OldMaps? = { do { return try OldMaps() } catch { print("old maps: \(error)"); return nil } }()
    /// The years at which the ground changes, for the marks on the time bar.
    static var changes: [Double] { shared.map { [Board.firstGrant] + $0.bases.map(\.y) + [2024] } ?? [] }

    let layers, bases: [Layer], before: Layer, meta: County.Meta, side, west, north: Double
    private let cat: Catalog, files: Set<String>, five, six: Set<TileKey>, range: [TileKey: SIMD2<Float>]
    private let raise, printed: Bitmap
    private let sheets = Sheets<Clear>(most: 4), lands = Sheets<Bitmap>(most: 4), reliefs = Sheets<Bitmap>(most: 3)

    init() throws {
        let c = try JSONDecoder().decode(Catalog.self, from: Files.bundled("catalog.json")), m = try JSONDecoder().decode(Manifest.self, from: Files.bundled("manifest.json"))
        cat = c; meta = try JSONDecoder().decode(County.Meta.self, from: Files.bundled("meta.json"))
        layers = c.layers.enumerated().map { var l = $1; l.index = $0; return l }; bases = layers.filter { $0.kind != "ground" }.sorted { $0.y < $1.y }
        guard let p = layers.first(where: { $0.id == "pre" }) else { throw CocoaError(.fileReadCorruptFile) }; before = p
        files = Set(c.atl); five = Set(c.d5.compactMap { TileKey($0[...]) }); six = Set(c.d6.compactMap { TileKey($0[...]) })
        side = m.s0; west = m.x0 - meta.x0 - (meta.x1 - meta.x0) / 2; north = meta.y1 - m.y1 - (meta.y1 - meta.y0) / 2
        var r: [TileKey: SIMD2<Float>] = [:]
        for (k, v) in m.tiles { if let k = TileKey(k[...]) { r[k] = SIMD2(v[0] - 60, v[1] + 60) } }
        for (k, v) in c.relief.bounds { if let k = TileKey(k[...]) { let o = r[k] ?? SIMD2(v[0], v[1]); r[k] = SIMD2(min(o.x, v[0]), max(o.y, v[1])) } }
        range = r
        raise = try Bitmap(Files.bundled("hist_dz.png"), gray: true); printed = try Bitmap(Files.bundled("map1900_2k.png"))
    }
    func base(_ y: Double) -> Layer? { bases.last { $0.y <= y } }
    var firstMap: Double { bases.first?.y ?? 1e9 }

    // MARK: which squares there are
    func has(_ k: TileKey, early: Bool) -> Bool {
        if k.z > 7 { return early && files.contains("a_8_\(k.x >> 3)_\(k.y >> 3)_\(before.index)") && has(k.land, early: true) }
        return range[k] != nil && (k.z <= cat.levels || k.z == 6 && five.contains(up(k, 5)) || k.z == 7 && early && six.contains(up(k, 6)))
    }
    func range(_ k: TileKey) -> SIMD2<Float> { range[k.land] ?? SIMD2(-60, 1200) }
    private func up(_ k: TileKey, _ z: Int) -> TileKey { TileKey(z, k.x >> (k.z - z), k.y >> (k.z - z)) }

    // MARK: files
    private func fetch(_ name: String) async throws -> Data { // name: without folder or ending
        let end = name.hasPrefix("a_8") ? ".avif" : ".webp"; if let d = try? Files.bundled(name + end) { return d }
        return try await Files.old(name + end, version: cat.revisions[name] ?? String(cat.v)) }
    private func file(_ z: Int, _ x: Int, _ y: Int, _ l: Layer) -> String? {
        guard x >= 0, y >= 0, x < 1 << z, y < 1 << z else { return nil }
        let n = z <= 3 ? 1 << z : 8, id = "a_\(z)_\(x / n)_\(y / n)_\(l.index)", q = cat.aliases[id] ?? id; return files.contains(q) ? q : nil }
    private func sheet(_ id: String) async throws -> Clear { try await sheets.get(id) { try Clear(await self.fetch(id)) } }

    /// One map's 256 x 256 dots for a square, not multiplied by alpha; nil where the map has nothing. Where it has no picture this
    /// sharp, its level-5 square is enlarged.
    func picture(_ l: Layer, _ k: TileKey) async throws -> [UInt8]? {
        let L5 = cat.levels
        if k.z <= L5 || five.contains(up(k, 5)), let id = file(k.z, k.x, k.y, l) {
            let n = k.z <= 3 ? 1 << k.z : 8, main = try await sheet(id), ox = k.x % n * 256, oy = k.y % n * 256
            guard ox + 256 <= main.w, oy + 256 <= main.h else { throw CocoaError(.fileReadCorruptFile) }
            var out = [UInt8](repeating: 0, count: 262_144), any = false
            for r in 0..<256 { for c in 0..<256 { let p = Self.dot(main, ox + c, oy + r), q = (r * 256 + c) * 4; if p.w > 0 { any = true }; for i in 0..<4 { out[q + i] = UInt8(p[i]) } } }
            if any && k.z >= L5 { // squares meet without a line: both sides of an edge get the average of the two dots there
                var beside: [String: Clear] = [id: main]
                if k.z == 8 { for dy in -1...1 { for dx in -1...1 where (k.x % n + dx + n) / n != 1 || (k.y % n + dy + n) / n != 1 { if let o = file(8, k.x + dx, k.y + dy, l), beside[o] == nil { beside[o] = try? await sheet(o) } } } }
                var melted: [(Int, UInt8)] = []
                func near(_ c: Int, _ r: Int) -> SIMD4<Int>? { let x = k.x + (c < 0 ? -1 : c > 255 ? 1 : 0), y = k.y + (r < 0 ? -1 : r > 255 ? 1 : 0); guard let o = file(k.z, x, y, l), let s = beside[o] else { return nil }
                    let p = Self.dot(s, x % n * 256 + (c + 256) % 256, y % n * 256 + (r + 256) % 256); return p.w > 100 ? p : nil }
                func meld(_ c: Int, _ r: Int) { let q = (r * 256 + c) * 4; guard out[q + 3] > 100 else { return }
                    let dx = c == 0 ? -1 : c == 255 ? 1 : 0, dy = r == 0 ? -1 : r == 255 ? 1 : 0; var sum = SIMD4(Int(out[q]), Int(out[q + 1]), Int(out[q + 2]), 0), m = 1
                    var ways: [(Int, Int)] = []; if dx != 0 { ways.append((dx, 0)) }; if dy != 0 { ways.append((0, dy)) }; if dx != 0 && dy != 0 { ways.append((dx, dy)) }
                    for (a, b) in ways { if let p = near(c + a, r + b) { sum = sum &+ p; m += 1 } }
                    for i in 0..<3 { melted.append((q + i, UInt8(sum[i] / m))) } }
                for i in 0..<256 { meld(i, 0); meld(i, 255); if i > 0 && i < 255 { meld(0, i); meld(255, i) } }
                for (q, v) in melted { out[q] = v }
            }
            if any { return out }; if k.z <= L5 { return nil }
        }
        guard k.z > L5 else { return nil }
        let s = k.z - L5, x5 = k.x >> s, y5 = k.y >> s, n = 256 >> s; guard let id = file(L5, x5, y5, l) else { return nil }
        let im = try await sheet(id), ox = x5 % 8 * 256 + (k.x - x5 << s) * n, oy = y5 % 8 * 256 + (k.y - y5 << s) * n
        guard ox + n <= im.w, oy + n <= im.h else { throw CocoaError(.fileReadCorruptFile) }
        var out = [UInt8](repeating: 0, count: 262_144), any = false; let scale = Float(n) / 256
        for r in 0..<256 { let v = min(max((Float(r) + 0.5) * scale - 0.5, 0), Float(n - 1)), j = min(Int(v), max(n - 2, 0)), fv = v - Float(j)
            for c in 0..<256 { let u = min(max((Float(c) + 0.5) * scale - 0.5, 0), Float(n - 1)), i = min(Int(u), max(n - 2, 0)), fu = u - Float(i), a = (oy + j) * im.w + ox + i, q = (r * 256 + c) * 4
                func at(_ o: Int) -> SIMD4<Float> { let p = im.bytes + o * 4; return SIMD4(Float(p[0]), Float(p[1]), Float(p[2]), Float(p[3])) }
                let m = (at(a) * (1 - fu) + at(a + 1) * fu) * (1 - fv) + (at(a + im.w) * (1 - fu) + at(a + im.w + 1) * fu) * fv; if m.w < 0.5 { continue }
                any = true; let k = 255 / m.w; out[q] = UInt8(min(255, m.x * k)); out[q + 1] = UInt8(min(255, m.y * k)); out[q + 2] = UInt8(min(255, m.z * k)); out[q + 3] = UInt8(m.w) } }
        return any ? out : nil
    }
    /// One dot, no longer multiplied by its alpha.
    @inline(__always) private static func dot(_ s: Clear, _ x: Int, _ y: Int) -> SIMD4<Int> {
        let p = s.bytes + (y * s.w + x) * 4, a = Int(p[3]); if a == 255 { return SIMD4(Int(p[0]), Int(p[1]), Int(p[2]), 255) }; if a == 0 { return .zero }
        return SIMD4(min(255, (Int(p[0]) * 255 + a / 2) / a), min(255, (Int(p[1]) * 255 + a / 2) / a), min(255, (Int(p[2]) * 255 + a / 2) / a), a)
    }

    // MARK: the ground, as 67 x 67 heights: the square's 65 x 65 and one past each edge
    func ground(_ k: TileKey, year y: Double) async throws -> [Float] { y < firstMap ? try await early(k) : try await later(k, y) }

    /// Before the first survey: heights of their own, every 10 m near by and every 80 m far off.
    private func early(_ k: TileKey) async throws -> [Float] {
        let R = cat.relief, S = Float(side) / Float(1 << k.z), over = S >= R.overviewStep * 64, space = over ? R.overviewStep : R.step, span = S / space, stride = span / 64
        let left = Float(k.x) * span, top = Float(k.y) * span, n = Float(R.samples), id = over ? "relief_overview" : "relief_\(Int(left / n))_\(Int(top / n))"
        let s = try await reliefs.get(id) { try Bitmap(await self.fetch(id)) }, p = s.bytes.assumingMemoryBound(to: UInt8.self), w = s.w, h = s.h
        let c0 = 1 + (over ? left : left.truncatingRemainder(dividingBy: n)), r0 = 1 + (over ? top : top.truncatingRemainder(dividingBy: n))
        func grid(_ i: Int, _ j: Int) -> Float { let o = (min(max(j, 0), h - 1) * w + min(max(i, 0), w - 1)) * 4; return Float(Int(p[o]) * 256 + Int(p[o + 1])) / R.unitsPerMeter }
        func at(_ c: Float, _ r: Float) -> Float { let r = min(Float(h - 2), r), i = Int(floor(c)), j = Int(floor(r)), u = c - Float(i), v = r - Float(j)
            if u == 0 && v == 0 { return grid(i, j) }; return (grid(i, j) * (1 - u) + grid(i + 1, j) * u) * (1 - v) + (grid(i, j + 1) * (1 - u) + grid(i + 1, j + 1) * u) * v }
        var out = [Float](repeating: 0, count: 67 * 67); let e = min(stride, 1) // the sheet has one point past its edge: a wider step past it follows the slope there
        for j in -1...65 { for i in -1...65 {
            let ci = min(max(i, 0), 64), ri = min(max(j, 0), 64), c = c0 + Float(ci) * stride, r = r0 + Float(ri) * stride; var v = at(c, r)
            if i != ci || j != ri { let q = at(c + Float(i - ci) * e, r + Float(j - ri) * e); v += (q - v) * (stride / e) }
            out[(j + 1) * 67 + i + 1] = v } }
        return out
    }

    /// From the first survey on: today's heights, and where the ground was changed since, the older ground until 1940.
    private func later(_ k: TileKey, _ y: Double) async throws -> [Float] {
        let sh = max(k.z - 3, 0), name = k.z <= 3 ? "h_t_\(k.z).webp" : "h_3_\(k.x >> sh)_\(k.y >> sh)_\(k.z).webp", land = try await lands.get(name) { try Bitmap(await Files.tile(name)) }
        let p = land.bytes.assumingMemoryBound(to: UInt8.self), across = land.w / 65, down = land.h / 65, cx = k.z <= 3 ? k.x : k.x - ((k.x >> sh) << sh), cy = k.z <= 3 ? k.y : k.y - ((k.y >> sh) << sh)
        func stored(_ i: Int, _ j: Int) -> Float? { var i = i, j = j, a = cx, b = cy
            if i < 0 { i += 64; a -= 1 } else if i > 64 { i -= 64; a += 1 }; if j < 0 { j += 64; b -= 1 } else if j > 64 { j -= 64; b += 1 }
            guard a >= 0, b >= 0, a < across, b < down, range[TileKey(k.z, k.x - cx + a, k.y - cy + b)] != nil else { return nil }
            let o = ((b * 65 + j) * land.w + a * 65 + i) * 4; return Float(Int(p[o]) * 256 + Int(p[o + 1])) / 50 - 60 }
        let W = meta.x1 - meta.x0, H = meta.y1 - meta.y0, S = side / Double(1 << k.z), dz = raise.bytes.assumingMemoryBound(to: UInt8.self), cd = printed.bytes.assumingMemoryBound(to: UInt8.self)
        var out = [Float](repeating: 0, count: 67 * 67)
        for j in -1...65 { for i in -1...65 {
            var v = stored(i, j) ?? stored(min(max(i, 0), 64), min(max(j, 0), 64))!
            if y < 1940 { let e = west + W / 2 + (Double(k.x) + Double(i) / 64) * S, n = north + H / 2 + (Double(k.y) + Double(j) / 64) * S
                let a = min(printed.w - 1, max(0, Int(e / W * Double(printed.w)))), b = min(printed.h - 1, max(0, Int(n / H * Double(printed.h)))), code = cd[(b * printed.w + a) * 4]
                if code == 0 || code == 255 { let c = min(raise.w - 1, max(0, Int((e / 60).rounded()))), r = min(raise.h - 1, max(0, Int((n / 60).rounded()))); v += Float(Int(dz[r * raise.w + c]) - 100) } }
            out[(j + 1) * 67 + i + 1] = v } }
        return out
    }
}

extension Files {
    private static let keptOld: URL = { let u = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("hist"); try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true); return u }()
    /// An old map's file: from the website the first time, then from the device. A new version has a new name.
    static func old(_ name: String, version v: String) async throws -> Data {
        let file = keptOld.appendingPathComponent(v + "-" + name); if let d = try? Data(contentsOf: file, options: .mappedIfSafe) { return d }
        let (d, r) = try await URLSession.shared.data(from: URL(string: "https://wearecontracosta.com/hist/\(name)?v=\(v)")!)
        guard (r as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        try? d.write(to: file, options: .atomic); return d
    }
}
