import Foundation
import Metal
import simd

/// History's opening: time runs backward for 16 seconds. The real sun, moon and stars go back over 24 days, skipping the nights, and
/// today's map shrinks into circles round the towns while the old map comes up between them. It is the website's own animation
/// (weather.js, rewind()), and so are its times and numbers. It never goes faster than about two and a half days a second: the light
/// must not flash three times a second or more. Afterward the stars stay over the old map.
final class Rewind: @unchecked Sendable {
    /// What the ground's shaders need to know (Sky in Shaders.msl).
    struct Sky { var sun = SIMD4<Float>(0, 1, 0, 0), sunC = SIMD4<Float>(repeating: 0), skyC = SIMD4<Float>(repeating: 0), groundC = SIMD4<Float>(repeating: 0), wall = SIMD4<Float>(repeating: 1), dots = SIMD4<Float>(repeating: 0) } // sun.w: how much of the light is this one, 0 to 1; dots: this frame's shift of the dots, and how far the lines on the old map have come in
    private struct Bake { var sun: SIMD4<Float>, county: SIMD2<Float>, R: Float, fade: Float, all: Float, towns: Float, pad = SIMD2<Float>(0, 0) }
    private struct StarU { var a, b, c: SIMD4<Float>; var k, lim, glow, px, spin: Float; var pad = SIMD3<Float>(repeating: 0) } // a, b, c: the sky's axes in the scene
    private struct BallU { var dir, sun, pole, right, up, color: SIMD4<Float>; var size, moon, day, fade: Float }

    private(set) var running = false, share: Double = 0 // share: how far it has run
    private(set) var sky = Sky()
    /// The lines and areas on the map come back in after it, 0 to 1.
    var shown: Float { running ? 0 : leaving ? 1 : Float(min(1, max(0, after / 1.8))) }
    /// The ground is lit by the moving sun, or still easing back to its usual light.
    var lit: Bool { running || sky.sun.w > 0 }
    /// Both maps show, each in its own dots.
    var both: Bool { running && share >= 0.3 }
    var moving: Bool { running || sky.sun.w > 0 || k != goal || (!leaving && after < 1.9) }
    var picture: MTLTexture { light }
    private var ended: (() -> Void)?

    private let county: SIMD2<Float>, heights: MTLTexture, light, open: MTLTexture, bakeP, openP: MTLRenderPipelineState, starP, trailP, ballP: MTLRenderPipelineState, none: MTLDepthStencilState
    private let stars: MTLBuffer, starCount: Int, trailCount: Int, moonT: MTLTexture
    private var towns = [SIMD4<Float>](repeating: SIMD4(0, 0, 0, 0), count: 32), opened = false, frames = 0
    private var start = Date(), table: [Double] = [], span = 0.0, after = 9.0, leaving = true, from: Float = 0
    private var k: Float = 0, goal: Float = 0, lim: Float = 5.5, glow: Float = 1.5, axes = matrix_identity_float3x3, sunDir = SIMD3<Float>(0, -1, 0), moonDir = SIMD3<Float>(0, -1, 0), sunAlt = -90.0, spin: Float = 0
    private let held = UserDefaults.standard.double(forKey: "rewindat") // for pictures: stops at this share of the way

    init(_ d: MTLDevice, _ c: County, towns t: [Town]) throws {
        county = SIMD2(c.width, c.depth)
        let lib = try d.makeLibrary(source: Rewind.shaders, options: nil)
        func pipe(_ v: String, _ f: String, _ format: MTLPixelFormat, screen: Bool) throws -> MTLRenderPipelineState {
            let p = MTLRenderPipelineDescriptor(); p.vertexFunction = lib.makeFunction(name: v); p.fragmentFunction = lib.makeFunction(name: f); let a = p.colorAttachments[0]!; a.pixelFormat = format
            if screen { p.rasterSampleCount = 4; p.depthAttachmentPixelFormat = .depth32Float; a.isBlendingEnabled = true; a.sourceRGBBlendFactor = .sourceAlpha; a.destinationRGBBlendFactor = .oneMinusSourceAlpha; a.sourceAlphaBlendFactor = .one; a.destinationAlphaBlendFactor = .oneMinusSourceAlpha }
            return try d.makeRenderPipelineState(descriptor: p) }
        openP = try pipe("pageV", "openF", .r8Unorm, screen: false); bakeP = try pipe("pageV", "bakeF", .rgba8Unorm, screen: false)
        starP = try pipe("starV", "starF", .bgra8Unorm_srgb, screen: true); trailP = try pipe("trailV", "trailF", .bgra8Unorm_srgb, screen: true); ballP = try pipe("ballV", "ballF", .bgra8Unorm_srgb, screen: true)
        let s = MTLDepthStencilDescriptor(); s.depthCompareFunction = .always; s.isDepthWriteEnabled = false; none = d.makeDepthStencilState(descriptor: s)!

        func texture(_ f: MTLPixelFormat, _ w: Int, _ h: Int, _ use: MTLTextureUsage, _ mode: MTLStorageMode) throws -> MTLTexture {
            let t = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: w, height: h, mipmapped: false); t.usage = use; t.storageMode = mode; guard let x = d.makeTexture(descriptor: t) else { throw CocoaError(.fileReadTooLarge) }; return x }
        let b = try Bitmap(Files.bundled("height.png")), g = b.heights().map { Float16($0) }, land = try texture(.r16Float, b.w, b.h, .shaderRead, .shared); heights = land
        g.withUnsafeBytes { land.replace(region: MTLRegionMake2D(0, 0, b.w, b.h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: b.w * 2) }
        let w = 896, h = Int(Float(w) * c.depth / c.width); light = try texture(.rgba8Unorm, w, h, [.shaderRead, .renderTarget], .private); open = try texture(.r8Unorm, w, h, [.shaderRead, .renderTarget], .private)
        let m = try Bitmap(Files.bundled("moon.jpg")); moonT = try texture(.rgba8Unorm, m.w, m.h, .shaderRead, .shared); moonT.replace(region: MTLRegionMake2D(0, 0, m.w, m.h), mipmapLevel: 0, withBytes: m.bytes, bytesPerRow: m.row)

        // every star of the Yale Bright Star Catalog, brightest first: direction, brightness, color (10 bytes each in stars.bin)
        let raw = [UInt8](try Files.bundled("stars.bin")), n = raw.count / 10
        var list: [(SIMD4<Float>, SIMD4<Float>)] = (0..<n).map { i in let o = i * 10; func p(_ j: Int) -> Float { Float(Int16(bitPattern: UInt16(raw[o + j * 2]) | UInt16(raw[o + j * 2 + 1]) << 8)) / 32767 }
            return (SIMD4(p(0), p(1), p(2), Float(raw[o + 6]) / 30 - 2), SIMD4(Float(raw[o + 7]), Float(raw[o + 8]), Float(raw[o + 9]), 255) / 255) }
        list.sort { $0.0.w < $1.0.w }; starCount = n; trailCount = list.firstIndex { $0.0.w >= 4.5 } ?? n
        let flat = list.flatMap { [$0.0, $0.1] }; guard let sb = d.makeBuffer(bytes: flat, length: flat.count * 16) else { throw CocoaError(.fileReadTooLarge) }; stars = sb

        // the towns the circles close on; a bigger town keeps a bigger circle
        func size(_ t: Town) -> Float { (t.v.last?.r ?? []).reduce(Float(0)) { s, poly in guard let f = poly.first else { return s }; var a: Float = 0; for i in stride(from: 0, to: f.count - 1, by: 2) { let j = (i + 2) % f.count; a += f[i] * f[j + 1] - f[j] * f[i + 1] }; return s + a } }
        let big = t.filter { $0.city && $0.c.count > 1 }.map { ($0, abs(size($0)) / 2) }.sorted { $0.1 > $1.1 }.prefix(32), most = max(big.first?.1 ?? 1, 1)
        for (i, (t, a)) in big.enumerated() { towns[i] = SIMD4(t.c[0], t.c[1], 0.45 + 0.55 * (a / most).squareRoot(), 0) }
    }

    // MARK: its clock
    func begin(_ done: @escaping () -> Void) {
        start = Date(); ended = done; running = true; leaving = false; share = 0; after = 0; from = k; goal = 0.9
        let now = start.timeIntervalSince1970, noon = 946_760_400.0 // 1 pm in the county: it never ends in the dark
        span = 24 * 86_400 + ((now - noon).truncatingRemainder(dividingBy: 86_400) + 86_400).truncatingRemainder(dividingBy: 86_400)
        // time counts fully with the sun well up and not at all in the dark, so each evening joins the morning before it
        let n = Int((span / 600).rounded(.up)); table = [0]; table.reserveCapacity(n + 1)
        for i in 1...n { let a = Rewind.sun(now - (Double(i) - 0.5) * 600, axes: Rewind.axes(now - (Double(i) - 0.5) * 600)).alt; table.append(table[i - 1] + min(1, max(0, (a - 2) / 4))) }
    }
    /// Leaving History: everything eases back to today.
    func leave() { running = false; ended = nil; leaving = true; goal = 0 }
    /// Straight to the stars, without the animation.
    func stay() { guard !running else { return }; leaving = false; after = 0; goal = 1; if k == 0 { let t = Date().timeIntervalSince1970; axes = Rewind.axes(t); lim = 6.5 } }

    /// Seconds before the start, at a share u of the way: slow at first, faster, then slow again.
    private func back(_ u: Double) -> Double {
        guard let all = table.last, all > 0 else { return 0 }; let w = all * (1 - cos(.pi * u)) / 2; var lo = 0, hi = table.count - 1
        while hi - lo > 1 { let m = (lo + hi) / 2; if table[m] < w { lo = m } else { hi = m } }
        return min(span, (Double(lo) + (table[hi] > table[lo] ? (w - table[lo]) / (table[hi] - table[lo]) : 0)) * 600)
    }
    /// One frame on. ready: the old map can be drawn; until then it waits before the circles start.
    func step(_ dt: Double, ready: Bool) {
        let dt = min(dt, 0.05); frames += 1; sky.dots.x = 5.588238 * Float(frames % 64)
        if !running { after += dt
            sky.sun.w = max(0, sky.sun.w - Float(dt / 2)); let d = Float(dt / 1.8); k = k < goal ? min(goal, k + d) : max(goal, k - d)
            if !leaving { lim = min(6.5, lim + d); glow = min(2.6, glow + 1.1 * d) }; return }
        share = min(1, share + dt / 16); if !ready { share = min(share, 0.3) }; if held > 0 { share = min(share, held) }
        let u = share, now = start.timeIntervalSince1970 - back(u), du = min(u, 0.01), rate = du > 0 ? (back(u) - back(u - du)) / 86_400 / (du * 16) : 0
        shine(now, soft: 0.7 * sm(0.8, 2.2, rate)); sky.sun.w = Float(sm(0, 0.08, u)) // from the map's usual light into this one
        let e = Float(sm(0, 0.08, u)); k = from + (0.9 - from) * e; lim = 5.5; glow = 1.5
        spin = -Float(2 * Double.pi / 86_164.1 * min(7200, back(u) - back(max(0, u - 1 / (12 * 16.0))))) // the streak: the sky crossed in the last twelfth of a second
        if share >= 1 { running = false; after = 0; goal = 1; spin = 0; let f = ended; ended = nil; f?() }
    }

    // MARK: the light at a moment
    private func shine(_ t: Double, soft: Double) {
        axes = Rewind.axes(t); let s = Rewind.sun(t, axes: axes); sunDir = s.dir; sunAlt = s.alt; moonDir = Rewind.moon(t, axes)
        func C(_ r: Double, _ g: Double, _ b: Double) -> SIMD3<Double> { SIMD3(r, g, b) }; func mix(_ a: SIMD3<Double>, _ b: SIMD3<Double>, _ t: Double) -> SIMD3<Double> { a + (b - a) * min(1, max(0, t)) }
        // sunlight thinned along its way through the air: a low sun is weaker and more orange
        let h = max(-0.5, sunAlt), m = 1 / (sin(h * .pi / 180) + 0.50572 * pow(h + 6.07995, -1.6364)), W = C(0.2126, 0.7152, 0.0722)
        let T = [0.1, 0.1773, 0.3441].map { exp(-$0 * m) / exp(-$0) }, v = C(T[0], T[1], T[2]), strong = dot(v, W), c = v / v.max(), L = dot(c, W), o = simd_max(C(L, L, L) + (c - C(L, L, L)) * (1 + 0.6 * (1 - sm(3, 25, sunAlt))), C(0, 0, 0)), sunC = o / o.max()
        var sunI = 2.6 * sm(-0.8, 5, sunAlt) * pow(strong, 0.35) * 1.08 * (1 + 0.6 * (1 - sm(2, 15, sunAlt)))
        let tw = sm(-14, 4, sunAlt), twc = 1 - abs(sm(-12, 6, sunAlt) * 2 - 1)
        var hc = mix(mix(C(0.32, 0.4, 0.7), C(0.82, 0.9, 1), tw), mix(sunC, C(0.95, 0.62, 0.7), 0.3), twc * 0.7); hc = mix(hc, C(0.6, 0.66, 0.86), 0.55 * (1 - tw)); let low = mix(C(0.2, 0.2, 0.25), C(0.23, 0.2, 0.18), tw)
        var skyI = 1.25 - 0.3 * tw, col = sunC
        sunI += (1.7 - sunI) * soft; col = mix(col, C(1, 0.94, 0.86), soft); skyI += (1.05 - skyI) * soft // steadier while it runs fast
        let level = min(1, (sunI * max(0.3, Double(sunDir.y)) + skyI) / 1.3), wall = (hc * 0.3 + C(0.7, 0.7, 0.7)) * (0.12 + 0.88 * level)
        func f(_ v: SIMD3<Double>) -> SIMD4<Float> { SIMD4(Float(v.x), Float(v.y), Float(v.z), 1) }
        sky.sun = SIMD4(sunDir, sky.sun.w); sky.sunC = f(col * sunI); sky.skyC = f(hc * skyI); sky.groundC = f(low * skyI); sky.wall = f(wall)
    }

    // MARK: where things stand in the sky. Short formulas, good to a fraction of a degree (the moon: about one)
    private static let lat = 37.93 * Double.pi / 180, lon = -122.02, turned = atan(tan((lon + 123) * .pi / 180) * sin(lat)) // turned: the map's north against true north
    /// The three axes of the star catalog as directions over the county.
    private static func axes(_ t: Double) -> simd_float3x3 {
        let n = t / 86_400 - 10_957.5, st = ((18.697374558 + 24.06570982441908 * n) * 15 + lon) * .pi / 180
        func over(_ v: SIMD3<Double>) -> SIMD3<Float> { let x = cos(st) * v.x + sin(st) * v.y, e = -sin(st) * v.x + cos(st) * v.y, u = cos(lat) * x + sin(lat) * v.z, n = -sin(lat) * x + cos(lat) * v.z
            return SIMD3(Float(e * cos(turned) - n * sin(turned)), Float(u), Float(-(n * cos(turned) + e * sin(turned)))) }
        return simd_float3x3(over(SIMD3(1, 0, 0)), over(SIMD3(0, 1, 0)), over(SIMD3(0, 0, 1)))
    }
    private static func toward(_ long: Double, _ lat: Double, _ n: Double, _ a: simd_float3x3) -> SIMD3<Float> { // from the sun's yearly path to the star axes
        let e = (23.439 - 3.6e-7 * n) * .pi / 180, x = cos(lat) * cos(long), y = cos(lat) * sin(long), z = sin(lat)
        return normalize(a * SIMD3(Float(x), Float(y * cos(e) - z * sin(e)), Float(y * sin(e) + z * cos(e)))) }
    private static func sun(_ t: Double, axes a: simd_float3x3) -> (dir: SIMD3<Float>, alt: Double) {
        let n = t / 86_400 - 10_957.5, g = (357.529 + 0.98560028 * n) * .pi / 180, L = (280.459 + 0.98564736 * n + 1.915 * sin(g) + 0.02 * sin(2 * g)) * .pi / 180, d = toward(L, 0, n, a)
        return (d, Double(asin(min(1, max(-1, d.y)))) * 180 / .pi) }
    private static func moon(_ t: Double, _ a: simd_float3x3) -> SIMD3<Float> {
        let n = t / 86_400 - 10_957.5, r = Double.pi / 180, M = (134.963 + 13.064993 * n) * r, F = (93.272 + 13.229350 * n) * r, D = (297.850 + 12.190749 * n) * r
        return toward((218.316 + 13.176396 * n + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D)) * r, 5.128 * sin(F) * r, n, a) }
    private func sm(_ a: Double, _ b: Double, _ x: Double) -> Double { let t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

    // MARK: drawing
    /// Before the map is drawn: which ground the hills leave in the sun, and today's share of each spot.
    func bake(_ cb: MTLCommandBuffer) {
        guard lit else { return }; let a = running ? sm(0.3, 1, share) : 1
        var u = Bake(sun: sky.sun, county: county, R: 42_000 * Float(pow(1 - a, 1.4)), fade: running ? Float(1 - sm(0.45, 1, share)) : 0, all: running ? Float(1 - sm(0.3, 0.4, share)) : 0, towns: 32)
        func page(_ t: MTLTexture, _ p: MTLRenderPipelineState) { let r = MTLRenderPassDescriptor(); r.colorAttachments[0].texture = t; r.colorAttachments[0].loadAction = .dontCare; r.colorAttachments[0].storeAction = .store
            guard let e = cb.makeRenderCommandEncoder(descriptor: r) else { return }
            e.setRenderPipelineState(p); e.setFragmentTexture(heights, index: 0); if t === light { e.setFragmentTexture(open, index: 1) }; e.setFragmentBytes(&u, length: MemoryLayout<Bake>.stride, index: 0); e.setFragmentBytes(towns, length: 32 * 16, index: 1); e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3); e.endEncoding() }
        if !opened { opened = true; page(open, openP) } // how open the sky is over each spot never changes
        page(light, bakeP)
    }
    /// Behind the map: the stars with their streaks, the sun and the moon.
    func drawSky(_ e: MTLRenderCommandEncoder, _ c: Camera, scale: Float) {
        guard k > 0 else { return }; var vp = c.matrix
        e.setDepthStencilState(none); e.setVertexBytes(&vp, length: 64, index: 0)
        var u = StarU(a: SIMD4(axes.columns.0, 0), b: SIMD4(axes.columns.1, 0), c: SIMD4(axes.columns.2, 0), k: k, lim: lim, glow: glow, px: scale, spin: spin)
        e.setVertexBytes(&u, length: MemoryLayout<StarU>.stride, index: 1); e.setVertexBuffer(stars, offset: 0, index: 2)
        e.setRenderPipelineState(starP); e.drawPrimitives(type: .point, vertexStart: 0, vertexCount: starCount)
        if running, spin != 0 { e.setRenderPipelineState(trailP); e.drawPrimitives(type: .line, vertexStart: 0, vertexCount: 12, instanceCount: trailCount) }
        guard lit else { return }
        let v = c.view, right = SIMD3<Float>(cos(v.turn), 0, -sin(v.turn)), up = cross(v.offset, right), dots = c.size.y * scale / c.tanY, warm = Float(1 - sm(2, 32, sunAlt)), day = Float(sm(-6, 6, sunAlt))
        for moon in [false, true] where moon || sunAlt > -1.2 { let color = SIMD3<Float>(1, 0.97, 0.88) + (SIMD3<Float>(1, 0.6, 0.3) - SIMD3<Float>(1, 0.97, 0.88)) * warm
            var b = BallU(dir: SIMD4(moon ? moonDir : sunDir, 0), sun: SIMD4(sunDir, 0), pole: SIMD4(axes.columns.2, 0), right: SIMD4(right, 0), up: SIMD4(up, 0), color: SIMD4(color, 1), size: dots * tan((moon ? 0.518 * 1.4 : 0.533) / 2 * .pi / 180), moon: moon ? 1 : 0, day: day, fade: sky.sun.w)
            e.setRenderPipelineState(ballP); e.setVertexBytes(&b, length: MemoryLayout<BallU>.stride, index: 1); e.setFragmentBytes(&b, length: MemoryLayout<BallU>.stride, index: 1); e.setFragmentTexture(moonT, index: 0); e.drawPrimitives(type: .point, vertexStart: 0, vertexCount: 1) }
    }

    private static let shaders = """
    #include <metal_stdlib>
    using namespace metal;
    constexpr sampler smoothS(filter::linear, address::clamp_to_edge);
    static float3 toLinear(float3 c) { return select(pow((c + 0.055) / 1.055, 2.4), c / 12.92, c <= 0.04045); }
    struct Page { float4 pos [[position]]; float2 uv; };
    vertex Page pageV(uint i [[vertex_id]]) { float2 p = float2((i << 1) & 2, i & 2); Page o; o.pos = float4(p * 2 - 1, 0, 1); o.uv = float2(p.x, 1 - p.y); return o; }
    struct Bake { float4 sun; float2 county; float R, fade, all, towns; float2 pad; };
    static float land(float2 p, constant Bake& b, texture2d<float> h) { return h.sample(smoothS, ((p + b.county / 2) / 60 + 0.5) / float2(h.get_width(), h.get_height())).r; }

    fragment float4 openF(Page in [[stage_in]], constant Bake& b [[buffer(0)]], texture2d<float> h [[texture(0)]]) {
      float2 p = (in.uv - 0.5) * b.county; float h0 = land(p, b, h) + 3, open = 0;
      for (int k = 0; k < 8; k++) { float a = float(k) * 0.7853982 + 0.39; float2 d = float2(cos(a), sin(a)); float t = 60, most = 0;
        for (int i = 0; i < 10; i++) { most = max(most, (land(p + d * t, b, h) - h0) / t); t *= 1.55; } open += 1 - sin(atan(most)); }
      return float4(open / 8);
    }
    // red: sunlight past the hills, soft-edged; green: open sky; blue: today's share of the map, in circles round the towns
    fragment float4 bakeF(Page in [[stage_in]], constant Bake& b [[buffer(0)]], constant float4* towns [[buffer(1)]], texture2d<float> h [[texture(0)]], texture2d<float> open [[texture(1)]]) {
      float2 p = (in.uv - 0.5) * b.county; float h0 = land(p, b, h) + 3, sun = 0;
      if (b.sun.y > -0.01) { float2 d = normalize(b.sun.xz + float2(1e-6)); float rise = b.sun.y / max(length(b.sun.xz), 1e-4), t = 45; sun = 1;
        for (int i = 0; i < 52; i++) { float ray = h0 + t * rise; if (ray > 1250) break; sun = min(sun, saturate(0.5 + (ray - land(p + d * t, b, h)) / (0.0095 * t + 25))); t *= 1.1; } }
      float in_ = 0; for (int i = 0; i < int(b.towns); i++) { float4 c = towns[i]; if (c.z <= 0) continue; float r = b.R * c.z; in_ = max(in_, 1 - smoothstep(r * 0.05, r * 1.3 + 1, length(p - c.xy))); }
      return float4(sun, open.sample(smoothS, in.uv).r, mix(in_ * b.fade, 1.0, b.all), 1);
    }

    struct StarU { float4 a, b, c; float k, lim, glow, px, spin; float3 pad; };
    struct Star { float4 dir; float4 color; };
    struct Dot { float4 pos [[position]]; float size [[point_size]]; float3 color; float alpha; };
    static float seen(float3 d, float mag, constant StarU& u, float least) { return u.k * smoothstep(-(u.lim + 0.4), -(u.lim - 0.6), -mag) * (d.y > 0 ? mix(0.6, 1.0, smoothstep(0.0, 0.05, d.y)) : 0.6 * (1 - smoothstep(0.15, 0.55, -d.y))) * clamp(pow(10.0, -0.4 * (mag - 2.5)), least, 1.0); }
    vertex Dot starV(uint i [[vertex_id]], constant float4x4& vp [[buffer(0)]], constant StarU& u [[buffer(1)]], const device Star* s [[buffer(2)]]) {
      Star q = s[i]; float3 d = normalize(q.dir.x * u.a.xyz + q.dir.y * u.b.xyz + q.dir.z * u.c.xyz); Dot o; o.pos = vp * float4(d, 0); o.pos.z = 0;
      o.alpha = min(1.0, seen(d, q.dir.w, u, 0.42) * u.glow); o.size = u.px * (1.8 + 1.1 * pow(max(0.0, 4.6 - q.dir.w), 0.85)); o.color = mix(float3(1), q.color.rgb, 0.55); if (o.alpha < 0.01) o.pos = float4(2, 2, 2, 1); return o;
    }
    // the website blends in screen values, this layer in light: hence the powers
    fragment float4 starF(Dot in [[stage_in]], float2 at [[point_coord]]) { float2 q = at * 2 - 1; float r = dot(q, q); if (r > 1) discard_fragment(); return float4(toLinear(in.color), pow(in.alpha * exp(-r * 2.6), 2.2)); }
    struct Streak { float4 pos [[position]]; float3 color; float alpha; };
    vertex Streak trailV(uint v [[vertex_id]], uint i [[instance_id]], constant float4x4& vp [[buffer(0)]], constant StarU& u [[buffer(1)]], const device Star* s [[buffer(2)]]) {
      Star q = s[i]; float f = float(v / 2 + v % 2) / 6, a = u.spin * f, c = cos(a), n = sin(a); float3 p = float3(c * q.dir.x - n * q.dir.y, n * q.dir.x + c * q.dir.y, q.dir.z), d = normalize(p.x * u.a.xyz + p.y * u.b.xyz + p.z * u.c.xyz);
      Streak o; o.pos = vp * float4(d, 0); o.pos.z = 0; o.alpha = seen(d, q.dir.w, u, 0.45) * (1 - 0.8 * f); o.color = mix(float3(1), q.color.rgb, 0.5); return o;
    }
    fragment float4 trailF(Streak in [[stage_in]]) { return float4(toLinear(in.color), pow(saturate(in.alpha), 2.2)); }

    struct BallU { float4 dir, sun, pole, right, up, color; float size, moon, day, fade; };
    struct Ball { float4 pos [[position]]; float size [[point_size]]; };
    vertex Ball ballV(constant float4x4& vp [[buffer(0)]], constant BallU& u [[buffer(1)]]) { Ball o; o.pos = vp * float4(u.dir.xyz, 0); o.pos.z = 0; o.size = u.size; return o; }
    fragment float4 ballF(Ball in [[stage_in]], float2 at [[point_coord]], constant BallU& u [[buffer(1)]], texture2d<float> map [[texture(0)]]) {
      float2 q = float2(at.x * 2 - 1, 1 - at.y * 2); float r = dot(q, q), rim = 1 - smoothstep(0.85, 1.0, r); if (r > 1) discard_fragment();
      if (u.moon < 0.5) { if (u.dir.y + q.y * 0.00465 < 0) discard_fragment(); return float4(toLinear(u.color.rgb), rim * u.fade); } // it sets behind a level horizon
      float3 toUs = -u.dir.xyz, n = normalize(u.right.xyz * q.x + u.up.xyz * q.y + toUs * sqrt(max(0.0, 1 - r))), N = normalize(u.pole.xyz - toUs * dot(u.pole.xyz, toUs)), E = cross(toUs, N);
      float2 uv = float2(0.5 + atan2(-dot(n, E), dot(n, toUs)) / 6.2831853, acos(clamp(dot(n, N), -1.0, 1.0)) / 3.14159265);
      float3 a = toLinear(map.sample(smoothS, uv, level(0)).rgb); a = a * a; float l = max(dot(n, u.sun.xyz), 0.0), lit = saturate(l * 6);
      float3 c = a * (float3(1, 0.98, 0.94) * min(1.0, l * 3) * 5 + float3(0.35, 0.42, 0.55) * (1 - u.day)) * (1 - 0.35 * u.day);
      float4 o = mix(float4(min(float3(1), sqrt(c)), lit + (1 - lit) * 0.3), float4(min(float3(1), 0.72 + 0.6 * sqrt(a)), saturate(l * 2.5) * 0.85), u.day); return float4(toLinear(o.rgb), pow(o.a, 1.5) * rim * u.fade);
    }
    """
}
