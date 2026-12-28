import Foundation
import CoreGraphics
import simd

/// The ground in one group of years: the map of that time over the ground from before the first survey, with the tribes' borders or
/// the ranchos laid over it. The pictures' colors are passed on as they are stored.
final class HistoryGround: GroundSource, @unchecked Sendable {
    let maps: OldMaps, year: Double, ranchos: [(index: Int, rings: [[SIMD2<Float>]])], borders: [[SIMD2<Float>]]
    private let early: Bool, base: OldMaps.Layer?, under: OldMaps.Layer?
    var last: Int { 8 }

    /// Two years with the same key look the same.
    @MainActor static func key(_ b: Board) -> String {
        guard b.tab == .history, b.year < 2024, let m = OldMaps.shared else { return "" }
        let y = b.year; return [m.base(y)?.id ?? "early", y < 1940 ? "a" : "b", b.on(.ranchos) && y < m.firstMap ? String(b.stories?.ranchos.filter { y >= $0.granted }.count ?? 0) : "-", b.tribesShown && b.on(.towns) && b.stories != nil ? "t" : "-"].joined(separator: "|")
    }
    @MainActor init?(_ b: Board) {
        guard let m = OldMaps.shared else { return nil }; maps = m; year = b.year; early = b.year < m.firstMap; base = m.base(b.year)
        let i = base.flatMap { l in m.bases.firstIndex { $0.id == l.id } } ?? 0; under = base?.kind == "colour" && i > 0 && m.bases[i - 1].kind == "colour" ? m.bases[i - 1] : nil
        let y = b.year; ranchos = early && b.on(.ranchos) ? (b.stories?.ranchos ?? []).enumerated().filter { y >= $1.granted }.map { ($0, $1.rings) } : []
        borders = b.tribesShown && b.on(.towns) ? b.stories?.borders ?? [] : []
    }
    func has(_ k: TileKey) -> Bool { maps.has(k, early: early) }
    func range(_ k: TileKey) -> SIMD2<Float> { maps.range(k) }

    func make(_ k: TileKey) async throws -> GroundTile {
        let heights = try await maps.ground(k, year: year), P = try await maps.picture(maps.before, k); var E: [UInt8]?, U: [UInt8]?
        if let base { E = try await maps.picture(base, k) }; if let under { U = try await maps.picture(under, k) }
        var out = P ?? [UInt8](repeating: 0, count: 262_144); let sheet = base?.kind == "era" && base!.y < 1950 // the old printed sheets leave the bay as blank paper: there the older water shows
        for (top, paper) in [(U, false), (E, sheet && P != nil)] { guard let top else { continue }
            for q in stride(from: 0, to: 262_144, by: 4) where top[q + 3] > 0 {
                var a = Float(top[q + 3]) / 255; if paper { a *= min(1, max(0, (Float(P![q + 3]) - 150) / 41)) }
                for i in 0..<3 { out[q + i] = UInt8(Float(out[q + i]) * (1 - a) + Float(top[q + i]) * a + 0.5) }; out[q + 3] = UInt8(min(255, Float(out[q + 3]) * (1 - a) + 255 * a + 0.5)) } }
        Self.spread(&out)
        return GroundTile(rgba: out, heights: heights, ink: ink(k), far: k.z <= 6 && !(early && maps.before.ownShade == true), level: base?.kind == "era" ? 0.8 : 1)
    }

    /// Dots past the county line take the nearest color in their row, then their column, so the edge does not turn into water.
    private static func spread(_ a: inout [UInt8]) {
        a.withUnsafeMutableBytes { raw in let d = raw.bindMemory(to: UInt32.self)
            func run(_ from: Int, _ step: Int) { for back in [false, true] { var last: UInt32?; for i in 0..<256 { let q = from + (back ? 255 - i : i) * step; if d[q] >> 24 > 100 { last = d[q] } else if let l = last { d[q] = l } } } }
            for r in 0..<256 { run(r * 256, 1) }; for c in 0..<256 { run(c, 256) } }
    }

    // MARK: lines and colors laid over the ground
    private static let hues: [Double] = [28, 95, 200, 330, 55, 160, 255, 10, 125, 290, 75, 185, 345, 40, 220, 140]
    private static let light: [Float] = (0..<256).map { let v = Float($0) / 255; return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
    private static func stored(_ v: Float) -> UInt8 { UInt8(min(255, max(0, 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1 / 2.4) - 0.055) + 0.5))) }

    private func ink(_ k: TileKey) -> [UInt8]? {
        let tribes = !borders.isEmpty; guard tribes || !ranchos.isEmpty else { return nil }
        let S = maps.side / Double(1 << k.z), x0 = maps.west + Double(k.x) * S, z0 = maps.north + Double(k.y) * S, scale = 256 / S, pad = tribes ? 4 / scale : 0
        func near(_ l: [SIMD2<Float>]) -> Bool { var a = SIMD2<Float>(repeating: 1e9), b = SIMD2<Float>(repeating: -1e9); for p in l { a = min(a, p); b = max(b, p) }
            return Double(b.x) >= x0 - pad && Double(a.x) <= x0 + S + pad && Double(b.y) >= z0 - pad && Double(a.y) <= z0 + S + pad }
        func path(_ ls: [[SIMD2<Float>]], close: Bool) -> CGPath { let p = CGMutablePath(); for l in ls { for (i, q) in l.enumerated() { let at = CGPoint(x: (Double(q.x) - x0) * scale, y: 256 - (Double(q.y) - z0) * scale); i == 0 ? p.move(to: at) : p.addLine(to: at) }; if close { p.closeSubpath() } }; return p }
        var d = [UInt8](repeating: 0, count: 262_144), any = false
        d.withUnsafeMutableBytes { raw in
            guard let c = CGContext(data: raw.baseAddress, width: 256, height: 256, bitsPerComponent: 8, bytesPerRow: 1024, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
            c.setLineJoin(.round); c.setLineCap(.round)
            if tribes { let l = borders.filter(near); if l.isEmpty { return }; any = true; c.addPath(path(l, close: false)); c.setLineWidth(1.5); c.setStrokeColor(red: 1, green: 1, blue: 1, alpha: 1); c.strokePath(); return }
            for r in ranchos where r.rings.contains(where: near) { any = true; c.saveGState(); let p = path(r.rings, close: true)
                // color washed in from the border and fading out inside, as the 1894 county map colors its ranchos
                let h = Self.hues[r.index % 16] / 60, chroma = 0.62 * 0.8, x = chroma * (1 - abs(h.truncatingRemainder(dividingBy: 2) - 1)), m = 0.6 - chroma / 2, t = [(chroma, x, 0), (x, chroma, 0), (0, chroma, x), (0, x, chroma), (x, 0, chroma), (chroma, 0, x)][Int(h) % 6]
                func color(_ a: Double) -> CGColor { CGColor(colorSpace: CGColorSpaceCreateDeviceRGB(), components: [t.0 + m, t.1 + m, t.2 + m, a].map { CGFloat($0) })! }
                c.addPath(p); c.clip(using: .evenOdd); c.setFillColor(color(0.1)); c.addPath(p); c.fillPath(using: .evenOdd); c.setStrokeColor(color(0.13))
                for w in 1...9 { c.setLineWidth(2 * 900 * Double(w) / 9 * scale); c.addPath(p); c.strokePath() }
                c.restoreGState() }
        }
        guard any else { return nil }
        // the picture is laid over the ground in linear light, so its colors are multiplied by alpha there
        for q in stride(from: 0, to: 262_144, by: 4) { let v = Float(d[q + 3]) / 255; if v == 0 { continue }; let a = v * (tribes ? 0.9 : 0.62)
            for i in 0..<3 { let c = tribes ? [245, 236, 214][i] : min(255, Int(Float(d[q + i]) / v + 0.5)); d[q + i] = Self.stored(a * Self.light[c]) }; d[q + 3] = UInt8(a * 255 + 0.5) }
        return d
    }
}
