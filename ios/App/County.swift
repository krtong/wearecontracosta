import Foundation
import simd

/// The county's shape: its outline, its ground heights, and how far any spot is outside the county line.
/// Metres, x east, y up, z south, measured from the middle of the map.
final class County: @unchecked Sendable {
    struct Meta: Decodable { let x0, x1, y0, y1, zmax, zmin: Double; let ring: [[Double]] }
    struct Heights: Decodable { let h: [Float]; let s: [Float] }
    static let curve: Float = 1 / (2 * 6_371_000) // Earth's curve, at true size: the ground falls away by distance squared times this
    static func drop(_ x: Float, _ z: Float) -> Float { (x * x + z * z) * curve }

    let meta: Meta, width: Float, depth: Float
    let ring: [SIMD3<Float>]       // along the county line, at the height of the ground
    private let w: Int, h: Int, cell: Float = 120
    private var low: [Float]       // the highest ground or water in each 120 m square; -60 off the county
    private var away: [Float]      // metres outside the county line, negative inside, smoothed
    private var nearest: [Int32]   // the closest square that is in the county

    init() throws {
        meta = try JSONDecoder().decode(Meta.self, from: Files.bundled("meta.json"))
        let rz = try JSONDecoder().decode(Heights.self, from: Files.bundled("ringz.json"))
        width = Float(meta.x1 - meta.x0); depth = Float(meta.y1 - meta.y0)
        let W = width, H = depth
        ring = meta.ring.enumerated().map { SIMD3(Float($1[0]) - W / 2, rz.h[$0], H / 2 - Float($1[1])) }
        let g = try Bitmap(Files.bundled("g120.png")); w = g.w; h = g.h; low = g.heights()
        let (w, h, low) = (w, h, low)
        let toLand = County.closest(w, h) { low[$0] > -59.9 }, toSea = County.closest(w, h) { low[$0] <= -59.9 }
        nearest = toLand.cell
        var s = (0..<(w * h)).map { (toLand.dist[$0] - toSea.dist[$0]) * 120 }
        for along in [true, false, true, false] { // smoothed over 7 squares along rows and columns, twice, so the view slides along the line evenly
            var b = s
            for y in 0..<h { for x in 0..<w { var sum: Float = 0
                for k in -3...3 { sum += along ? s[y * w + min(w - 1, max(0, x + k))] : s[min(h - 1, max(0, y + k)) * w + x] }
                b[y * w + x] = sum / 7 } }
            s = b
        }
        away = s
    }

    /// For each square, the closest one that `land` accepts.
    private static func closest(_ w: Int, _ h: Int, _ land: (Int) -> Bool) -> (cell: [Int32], dist: [Float]) {
        var n = [Int32](repeating: -1, count: w * h), d = [Float](repeating: 1e9, count: w * h)
        for i in 0..<(w * h) where land(i) { n[i] = Int32(i); d[i] = 0 }
        func look(_ x: Int, _ y: Int, _ dx: Int, _ dy: Int) {
            let a = x + dx, b = y + dy; if a < 0 || b < 0 || a >= w || b >= h { return }
            let c = Int(n[b * w + a]); if c < 0 { return }
            let i = y * w + x, e = hypotf(Float(c % w - x), Float(c / w - y)); if e < d[i] { d[i] = e; n[i] = Int32(c) }
        }
        for y in 0..<h {
            for x in 0..<w { look(x, y, -1, 0); look(x, y, 0, -1); look(x, y, -1, -1); look(x, y, 1, -1) }
            for x in stride(from: w - 1, through: 0, by: -1) { look(x, y, 1, 0) }
        }
        for y in stride(from: h - 1, through: 0, by: -1) {
            for x in stride(from: w - 1, through: 0, by: -1) { look(x, y, 1, 0); look(x, y, 0, 1); look(x, y, 1, 1); look(x, y, -1, 1) }
            for x in 0..<w { look(x, y, -1, 0) }
        }
        return (n, d)
    }

    /// The top of the ground or water there as drawn, or nil off the county.
    func ground(_ x: Float, _ z: Float) -> Float? {
        let c = (x + width / 2) / cell, r = (z + depth / 2) / cell
        guard c >= 0, r >= 0, c < Float(w - 1), r < Float(h - 1) else { return nil }
        let a = Int(r) * w + Int(c), g = max(low[a], low[a + 1], low[a + w], low[a + w + 1])
        return g <= -59.9 ? nil : g - County.drop(x, z)
    }

    func outside(_ x: Float, _ z: Float) -> Float {
        let c = (x + width / 2) / cell, r = (z + depth / 2) / cell, a = min(max(c, 0), Float(w) - 1.001), b = min(max(r, 0), Float(h) - 1.001)
        let i = Int(a), j = Int(b), u = a - Float(i), v = b - Float(j), k = j * w + i
        return (away[k] * (1 - u) + away[k + 1] * u) * (1 - v) + (away[k + w] * (1 - u) + away[k + w + 1] * u) * v + hypotf(c - a, r - b) * cell
    }

    /// The nearest spot on the county.
    func nearestSpot(_ x: Float, _ z: Float) -> (x: Float, z: Float, y: Float) {
        let c = min(max(Int((x + width / 2) / cell), 0), w - 1), r = min(max(Int((z + depth / 2) / cell), 0), h - 1), n = max(0, Int(nearest[r * w + c]))
        return (Float(n % w) * cell - width / 2, Float(n / w) * cell - depth / 2, max(0, low[n]))
    }

    /// Where a sightline from `p` along `d` meets the ground, as a distance; nil when it runs out over the horizon.
    func reach(_ p: SIMD3<Float>, _ d: SIMD3<Float>) -> Float? {
        if d.y > -0.01 { return nil }
        var t: Float = 0
        for i in 0..<400 where t < 2e6 {
            let q = p + d * t, over = q.y - (ground(q.x, q.z) ?? -County.drop(q.x, q.z))
            if over < 0.5 { return i > 0 ? t : nil }
            t += max(0.5, over * 0.6)
        }
        return nil
    }
}
