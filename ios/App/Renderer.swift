import UIKit
import Metal
import QuartzCore
import simd
import os

/// Draws the map (and the seal before it) into one layer, only while something is changing.
@MainActor final class Renderer {
    struct Frame { var vp: simd_float4x4, eye: SIMD4<Float>, county: SIMD2<Float>, curve: Float, aspect: Float }
    let device: MTLDevice, queue: MTLCommandQueue, layer: CAMetalLayer
    private(set) var camera: Camera?
    private var today: Tiles?, tiles: Tiles?, next: Tiles?, old: Tiles?, changed = 0.0, asked = 0.0 // tiles: the map on screen; next: one still being fetched; old: one dissolving away
    private var seal: Seal?, spread: Float = 1, landed = false, wake = 30
    private let back, solid, edge, oldSolid, oldEdge, rock, shadow, gold, pane, skyToday, skyOld, skyRock: MTLRenderPipelineState
    private let deep, over, none: MTLDepthStencilState
    private var grid, index, wide, sides, floor: MTLBuffer?, sideCount = 0, rockT, shadeT, waterT, maskT, lightT, color, depth: MTLTexture?
    private var rewind: Rewind?, later: GroundSource?, readying = false, fade: Float = 1 // History's opening (Rewind.swift); later: a map asked for while it ran
    private var quarter = 0, quarterWide = 0, last = 0.0, insets = UIEdgeInsets.zero
    /// Drawn on the map, after the ground and with its depth; the frame is in vertex buffer 0. Shapes on the map belong here.
    var overlay: ((MTLRenderCommandEncoder, Frame) -> Void)?
    /// After every change of the view, once the map has landed: where pins and names move.
    var onMove: ((Camera) -> Void)?
    /// How strongly lines, pins and names may show, 0 to 1: they are away while time runs back.
    var onFade: ((Float) -> Void)?
    var onSeal: ((UIImage) -> Void)?, onLanded: (() -> Void)?, onProblem: ((String) -> Void)?
    private let log = Logger(subsystem: "com.wearecontracosta.app", category: "map"), test = UserDefaults.standard

    init(_ l: CAMetalLayer) throws {
        guard let d = MTLCreateSystemDefaultDevice(), let q = d.makeCommandQueue() else { throw CocoaError(.featureUnsupported) }
        device = d; queue = q; layer = l
        l.device = d; l.pixelFormat = .bgra8Unorm_srgb; l.framebufferOnly = true; l.isOpaque = true; l.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
        let lib = try d.makeLibrary(source: String(contentsOf: Bundle.main.url(forResource: "Shaders", withExtension: "msl")!, encoding: .utf8), options: nil)
        func pipe(_ v: String, _ f: String, blend: Bool = false, dots: Bool = false) throws -> MTLRenderPipelineState {
            let p = MTLRenderPipelineDescriptor(); p.vertexFunction = lib.makeFunction(name: v); p.fragmentFunction = lib.makeFunction(name: f); p.rasterSampleCount = 4; p.depthAttachmentPixelFormat = .depth32Float
            let c = p.colorAttachments[0]!; c.pixelFormat = .bgra8Unorm_srgb; p.isAlphaToCoverageEnabled = dots
            if blend { c.isBlendingEnabled = true; c.sourceRGBBlendFactor = .sourceAlpha; c.destinationRGBBlendFactor = .oneMinusSourceAlpha; c.sourceAlphaBlendFactor = .one; c.destinationAlphaBlendFactor = .oneMinusSourceAlpha }
            return try d.makeRenderPipelineState(descriptor: p)
        }
        back = try pipe("backV", "backF", blend: true); solid = try pipe("tileV", "tileF"); edge = try pipe("tileV", "tileEdgeF", dots: true); oldSolid = try pipe("tileV", "oldF"); oldEdge = try pipe("tileV", "oldEdgeF", dots: true); rock = try pipe("sideV", "rockF"); shadow = try pipe("sideV", "shadowF", blend: true)
        skyToday = try pipe("tileV", "skyF"); skyOld = try pipe("tileV", "skyOldF"); skyRock = try pipe("sideV", "skyRockF")
        gold = try pipe("sealV", "sealF"); pane = try pipe("paneV", "paneF", blend: true)
        func depthState(_ c: MTLCompareFunction, _ w: Bool) -> MTLDepthStencilState { let s = MTLDepthStencilDescriptor(); s.depthCompareFunction = c; s.isDepthWriteEnabled = w; return d.makeDepthStencilState(descriptor: s)! }
        deep = depthState(.greaterEqual, true); over = depthState(.always, true); none = depthState(.greaterEqual, false)
    }

    // MARK: loading
    func load() {
        let d = device, q = queue
        Task {
            do {
                let s = try await Task.detached(priority: .userInitiated) { try Seal(d, q) }.value; if !test.bool(forKey: "nointro") { seal = s; wake = 5 }
                if let im = s.still(d, q, body: gold, pane: pane, depth: deep, dots: 240) { onSeal?(UIImage(cgImage: im)) }
                let p = try await Task.detached(priority: .userInitiated) { try Parts(d, q) }.value
                (rockT, shadeT, waterT, maskT, lightT, grid, index, wide, sides, floor) = (p.rock, p.shade, p.water, p.mask, p.light, p.grid, p.index, p.wide, p.sides, p.floor); quarter = p.quarter; quarterWide = p.quarterWide; sideCount = p.sideCount
                today = p.tiles; tiles = p.tiles; camera = Camera(p.county); fit(first: true)
            } catch { log.error("load: \(error)"); onProblem?("The map’s files could not be opened. Please reinstall the app.") }
        }
    }
    /// Everything made once, away from the screen's thread.
    struct Parts: @unchecked Sendable {
        let county: County, tiles: Tiles, rock, shade, water, mask, light: MTLTexture, grid, index, wide, sides, floor: MTLBuffer, quarter, quarterWide, sideCount: Int
        init(_ d: MTLDevice, _ q: MTLCommandQueue) throws {
            county = try County(); let c = county
            func one(_ name: String) throws -> (Bitmap, MTLTexture) { try autoreleasepool { // one byte a dot
                let b = try Bitmap(Files.bundled(name), gray: true), t = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .r8Unorm, width: b.w, height: b.h, mipmapped: true); t.storageMode = .shared; t.usage = .shaderRead
                guard let x = d.makeTexture(descriptor: t), let cb = q.makeCommandBuffer(), let e = cb.makeBlitCommandEncoder() else { throw CocoaError(.fileReadTooLarge) }
                x.replace(region: MTLRegionMake2D(0, 0, b.w, b.h), mipmapLevel: 0, withBytes: b.bytes, bytesPerRow: b.w); e.generateMipmaps(for: x); e.endEncoding(); cb.commit(); return (b, x)
            } }
            let m = try one("mask.png"); mask = m.1; water = try one("water.png").1; shade = try one("shade.jpg").1; light = try one("hist_light.jpg").1
            tiles = try Tiles(d, q, c, mask: m.0)
            // the rock on the cut sides comes ready for the graphics chip, every size after the other
            #if targetEnvironment(simulator)
            let skip = 1 // the simulator takes pictures up to 8192 wide; every iPhone this app runs on takes 16384
            #else
            let skip = 0
            #endif
            let wall = try Files.bundled("wall.astc"), t = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .astc_6x6_ldr, width: 16384 >> skip, height: 1024 >> skip, mipmapped: true); t.storageMode = .shared; t.usage = .shaderRead
            guard let r = d.makeTexture(descriptor: t) else { throw CocoaError(.fileReadTooLarge) }
            wall.withUnsafeBytes { p in var at = 0; for l in 0..<(r.mipmapLevelCount + skip) { let w = max(1, 16384 >> l), h = max(1, 1024 >> l), row = (w + 5) / 6 * 16
                if l >= skip { r.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: l - skip, withBytes: p.baseAddress! + at, bytesPerRow: row) }; at += row * ((h + 5) / 6) } }
            rock = r

            // one grid of points shared by every tile, and its triangles quarter by quarter; the border points are repeated, lowered, to hide cracks
            let n = Tiles.n; var g = (0..<(n * n)).map { SIMD2(UInt16($0), 0) }, low: [Int: UInt16] = [:]
            for i in 0..<n { for k in [i, (n - 1) * n + i, i * n, i * n + n - 1] where low[k] == nil { low[k] = UInt16(g.count); g.append(SIMD2(UInt16(k), 1)) } }
            func triangles(_ s: Int) -> [UInt16] { var ix: [UInt16] = [] // s: every point, or every other one
                for qy in 0..<2 { for qx in 0..<2 {
                    let xs = stride(from: qx * 32, to: qx * 32 + 32, by: s), ys = stride(from: qy * 32, to: qy * 32 + 32, by: s)
                    for j in ys { for i in xs { let a = UInt16(j * n + i), b = a + UInt16(s), e = a + UInt16(n * s), f = e + UInt16(s); ix += [a, e, b, b, e, f] } }
                    func skirt(_ a: Int, _ b: Int) { ix += [UInt16(a), UInt16(b), low[a]!, low[a]!, UInt16(b), low[b]!] }
                    let row = qy * (n - 1) * n, col = qx * (n - 1); for i in xs { skirt(row + i, row + i + s) }; for j in ys { skirt(j * n + col, (j + s) * n + col) }
                } }
                return ix }
            let ix = triangles(1), half = triangles(2); wide = d.makeBuffer(bytes: half, length: half.count * 2)!
            quarter = ix.count / 4; quarterWide = half.count / 4; grid = d.makeBuffer(bytes: g, length: g.count * 4)!; index = d.makeBuffer(bytes: ix, length: ix.count * 2)!

            // the cut sides, from the ground down to the block's foot; lit by the line's direction averaged over about 2 km
            let ring = c.ring, count = ring.count, zmin = Float(c.meta.zmin), R: Float = 1121; var v: [Float] = []; v.reserveCapacity(count * 48)
            func side(_ k: Int) -> (top: [Float], foot: [Float]) {
                let p = ring[k % count]; var t = SIMD2<Float>(0, 0)
                for j in stride(from: -40, through: 40, by: 1) { let a = ring[(k + j - 1 + count) % count], b = ring[(k + j + 1 + count) % count]; t += SIMD2(b.x - a.x, b.z - a.z) * exp(-Float(j * j) / 800) }
                let m = normalize(SIMD2(-t.y, t.x)), u = (Float(k) + 0.5) / Float(count)
                func vOf(_ h: Float) -> Float { (((1200 - h) / 11200) * (R - 1) + 0.5) / R }
                return ([p.x, p.y, p.z, m.x, 0, m.y, u, vOf(p.y)], [p.x, zmin, p.z, m.x, 0, m.y, u, vOf(zmin)])
            }
            // the averaged direction points out of the county, whichever way round the line is stored
            var area: Float = 0; for k in 0..<count { let a = ring[k], b = ring[(k + 1) % count]; area += a.x * b.z - b.x * a.z }
            var was = side(0); for k in 1...count { let s = side(k); v += was.top + was.foot + s.top + s.top + was.foot + s.foot; was = s }
            if area > 0 { for k in stride(from: 0, to: v.count, by: 8) { v[k + 3] = -v[k + 3]; v[k + 5] = -v[k + 5] }
                for k in stride(from: 0, to: v.count, by: 24) { for i in 8..<16 { v.swapAt(k + i, k + i + 8) } } } // every triangle now runs the same way round seen from outside
            sideCount = v.count / 8; sides = d.makeBuffer(bytes: v, length: v.count * 4)!
            let w = c.width * 0.575, h = c.depth * 0.8, y = zmin - 9000; func f(_ a: Float, _ b: Float) -> [Float] { [a * w, y, b * h, 0, 1, 0, a, b] }
            let s = f(-1, -1) + f(1, -1) + f(-1, 1) + f(-1, 1) + f(1, -1) + f(1, 1); floor = d.makeBuffer(bytes: s, length: s.count * 4)!
        }
    }

    // MARK: size
    func resize(_ s: CGSize, scale: CGFloat, insets i: UIEdgeInsets) {
        let px = CGSize(width: (s.width * scale).rounded(), height: (s.height * scale).rounded()); insets = i; guard px.width > 1, px.height > 1 else { return }
        layer.contentsScale = scale
        if layer.drawableSize != px || color == nil { layer.drawableSize = px
            func target(_ f: MTLPixelFormat) -> MTLTexture? { let t = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: Int(px.width), height: Int(px.height), mipmapped: false); t.textureType = .type2DMultisample; t.sampleCount = 4; t.usage = .renderTarget
                #if targetEnvironment(simulator)
                t.storageMode = .private
                #else
                t.storageMode = .memoryless // lives only on the graphics chip while a frame is drawn
                #endif
                return device.makeTexture(descriptor: t) }
            color = target(.bgra8Unorm_srgb); depth = target(.depth32Float) }
        screen = SIMD2(Float(s.width), Float(s.height)); fit(first: false)
    }
    private var screen = SIMD2<Float>(1, 1)
    private func fit(first: Bool) {
        guard let c = camera, screen.x > 1 else { return }
        let atHome = first || length(c.view.target - c.home.target) < 1 && abs(c.view.far - c.home.far) < 1
        c.size = screen; c.top = Float(insets.top); c.bottom = Float(insets.bottom)
        // the website's own framing (frame.js): held upright, from the west, so the county's long side runs up the screen; sideways, from the south
        let up = screen.x < screen.y, deg = Float.pi / 180; c.home = up ? c.whole(tilt: 44 * deg, turns: [-84 * deg, -94 * deg, -104 * deg]) : c.whole(tilt: 54 * deg, turns: [5 * deg]); spread = c.spread(c.home)
        if atHome { c.set(c.home) }
        if first, let s = test.string(forKey: "view") { let v = s.split(separator: ",").compactMap { Float($0) }; if v.count == 5 { c.set(Sight(target: SIMD3(v[0], c.county.ground(v[0], v[1]) ?? 0, v[1]), far: v[2], tilt: v[3], turn: v[4])) } }
        wake = max(wake, 5)
    }
    func fly(to s: Sight, _ time: Double = 1.4) { guard let c = camera, landed else { return }; c.fly(s, time); touch() }
    /// Shows another map, or today's photo again (nil). The one on screen stays until every square of the view is ready, then the whole map dissolves into the new one.
    func show(_ s: GroundSource?) {
        guard let today else { return }
        if let r = rewind, r.running { if s == nil { r.leave(); later = nil } else if r.both { later = s; return } }
        if s == nil && tiles === today { next = nil; return }; if let s, tiles?.source === s { next = nil; return }
        if old != nil { let o = old; old = nil; if o === today { o?.rest() } }
        if s != nil && next === today { today.rest() }
        next = s.map { Tiles(today, source: $0) } ?? today; asked = 0; touch()
    }
    // MARK: History's opening
    /// Made ready ahead of time, away from the screen's thread.
    func readyRewind(_ towns: [Town]) {
        guard !readying, let c = camera?.county else { return }; readying = true; let d = device
        Task { do { rewind = try await Task.detached(priority: .utility) { try Rewind(d, c, towns: towns) }.value } catch { log.error("rewind: \(error)") } }
    }
    var canRewind: Bool { rewind != nil }
    /// Into History: time runs back while today's photo gives way to the old map. With Reduce Motion on, the map changes as usual under the stars.
    func enter(_ s: GroundSource) {
        guard let r = rewind, tiles === today, next == nil, !UIAccessibility.isReduceMotionEnabled, test.string(forKey: "tab") == nil || test.bool(forKey: "rewind") else { show(s); rewind?.stay(); return }
        show(s); later = nil; r.begin { [weak self] in self?.arrived() }; tellFade()
    }
    func leaveHistory() { show(nil); rewind?.leave(); tellFade(); touch() }
    private func arrived() { // the old map has the whole screen already, so nothing dissolves
        guard let n = next else { return }; tiles = n; next = nil; old = nil; today?.rest(); if let l = later { later = nil; show(l) } }
    private func tellFade() { let f = rewind?.shown ?? 1; if f != fade { fade = f; onFade?(f) } }

    var changing: Bool { next != nil || old != nil || rewind?.moving == true }
    func touch() { wake = max(wake, 20) }
    func home() { guard let c = camera, landed else { return }; c.fly(c.home, 1.4); touch() }
    func lowMemory() { for t in [today, tiles, next] { t?.trim(true); t?.most = 160 }; log.notice("low memory") }

    // MARK: a frame
    func frame(_ link: CADisplayLink) {
        let now = link.timestamp, dt = Float(min(0.1, last > 0 ? now - last : 0)); last = now; count(now, link)
        var intro: Seal?
        if let s = seal { let ready = tiles.map { $0.covered && !$0.busy } ?? false
            if s.step(now, dt, ready: ready) { intro = s } else { seal = nil; camera?.set(camera!.home); land() }; wake = max(wake, 2) }
        else if !landed, let t = tiles, t.covered { land() }
        if let c = camera {
            if let s = intro { var v = c.home; if s.flying { let q = spread / (0.97 * s.ring); v.far *= pow(1 + q * q * q * q, 0.25) }; c.set(v) }
            else if tour(c, now) || c.step(now, dt) { wake = max(wake, 3) }
            for t in [tiles, next, old] { t?.update(matrix: c.matrix, eye: c.view.eye, focal: Float(layer.drawableSize.height) / (2 * c.tanY), now: now); if t?.busy == true { wake = max(wake, 2) } }
            if let r = rewind, intro == nil, r.moving, r.running || r.shown > 0 || next == nil { // names wait for the map they belong to
                 let n = next; r.step(Double(dt), ready: n.map { $0.covered && (!$0.busy || asked > 0 && now - asked > 20) } ?? true); wake = max(wake, 2); tellFade() }
            if let n = next { if asked == 0 { asked = now }; if rewind?.running != true, n.covered && (!n.busy || now - asked > 20) { old = tiles; tiles = n; next = nil; changed = now } }
            if let o = old { wake = max(wake, 2); if now - changed > 1.5 { old = nil; if o === today { o.rest() } } }
            if landed, c.view != told || screen != toldSize { told = c.view; toldSize = screen; onMove?(c) }
        }
        // at rest, or only turning slowly after the landing, 30 pictures a second look the same and spare the battery
        let calm = intro == nil && !changing && (wake == 0 || camera?.turningSlowly == true)
        if calm != slow { slow = calm; link.preferredFrameRateRange = calm ? CAFrameRateRange(minimum: 15, maximum: 30, preferred: 30) : CAFrameRateRange(minimum: 30, maximum: 120, preferred: 120) }
        guard wake > 0, let color, let depth, intro != nil || tiles != nil, let cb = queue.makeCommandBuffer(), let target = layer.nextDrawable() else { return }
        wake -= 1; drawn += 1
        let p = MTLRenderPassDescriptor(); p.colorAttachments[0].texture = color; p.colorAttachments[0].resolveTexture = target.texture; p.colorAttachments[0].loadAction = .dontCare; p.colorAttachments[0].storeAction = .multisampleResolve
        p.depthAttachment.texture = depth; p.depthAttachment.loadAction = .clear; p.depthAttachment.clearDepth = 0; p.depthAttachment.storeAction = .dontCare
        if intro == nil { rewind?.bake(cb) }
        guard let e = cb.makeRenderCommandEncoder(descriptor: p) else { return }
        var one: Float = 1; e.setDepthStencilState(over); e.setRenderPipelineState(back); e.setFragmentBytes(&one, length: 4, index: 0); e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        if intro == nil, let c = camera { rewind?.drawSky(e, c, scale: Float(layer.contentsScale)) }
        if intro == nil || intro!.flying { map(e) }
        if let s = intro {
            if s.flying { var a = 1 - s.clear; e.setDepthStencilState(over); e.setRenderPipelineState(back); e.setFragmentBytes(&a, length: 4, index: 0); e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3) }
            e.setDepthStencilState(deep); s.draw(e, body: gold, pane: pane, aspect: screen.x / max(screen.y, 1))
        }
        e.endEncoding(); cb.present(target)
        if stats { cb.addCompletedHandler { [weak self] b in let t = (b.gpuEndTime - b.gpuStartTime) * 1000; Task { @MainActor in self?.gpu.append(t) } } }
        cb.commit()
    }
    private var slow = false
    private var told: Sight?, toldSize = SIMD2<Float>(0, 0)
    private func land() { landed = true; if screen.x < screen.y, let c = camera, c.view == c.home { c.turnSlowly(by: -20 * .pi / 180) }; onLanded?(); wake = max(wake, 10) }

    private func map(_ e: MTLRenderCommandEncoder) {
        guard let c = camera, let tiles, let grid, let index, let wide, let sides, let floor else { return }
        var f = Frame(vp: c.matrix, eye: SIMD4(c.view.eye, 1), county: SIMD2(c.county.width, c.county.depth), curve: County.curve, aspect: c.aspect)
        e.setVertexBytes(&f, length: MemoryLayout<Frame>.stride, index: 0)
        e.setDepthStencilState(none); e.setRenderPipelineState(shadow); e.setVertexBuffer(floor, offset: 0, index: 2); e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 6)
        e.setDepthStencilState(deep); e.setVertexBuffer(grid, offset: 0, index: 3); for (i, t) in [shadeT, waterT, maskT].enumerated() { e.setFragmentTexture(t, index: i + 1) }
        e.setFragmentTexture(lightT, index: 5); let k = old == nil ? 1 : smooth(0, 1, Float((last - changed) / 1.5))
        let sky = rewind.flatMap { $0.lit ? $0 : nil }, both = sky?.both == true && next != nil
        if let r = sky { var s = r.sky; s.dots.y = r.shown; e.setFragmentBytes(&s, length: MemoryLayout<Rewind.Sky>.stride, index: 3); e.setFragmentTexture(r.picture, index: 6) }
        if let old { draw(old, e, keep: SIMD2(k, 1), grid: index, wide, sky: sky != nil) }
        if both, let next { draw(next, e, keep: SIMD2(0, 1), grid: index, wide, sky: true, share: -1) }
        draw(tiles, e, keep: SIMD2(0, old == nil ? 1 : k), grid: index, wide, sky: sky != nil, share: both ? 1 : 0)
        e.setCullMode(.back); e.setFrontFacing(.counterClockwise) // the far sides' backs would stand up behind low ground
        e.setRenderPipelineState(sky == nil ? rock : skyRock); e.setVertexBuffer(sides, offset: 0, index: 2); e.setFragmentTexture(rockT, index: 0); e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: sideCount); e.setCullMode(.none)
        if landed { overlay?(e, f) }
    }
    private func draw(_ t: Tiles, _ e: MTLRenderCommandEncoder, keep: SIMD2<Float>, grid index: MTLBuffer, _ wide: MTLBuffer, sky: Bool, share: Float = 0) { // share: while two maps are on screen, 1 for today's and -1 for the old one
        let part = keep != SIMD2(0, 1), history = t.source != nil
        for whole in [true, false] { e.setRenderPipelineState(sky ? (history ? skyOld : skyToday) : whole && !part ? (history ? oldSolid : solid) : (history ? oldEdge : edge))
            for d in t.draws where d.whole == whole {
                var u = d.u; u.keep = keep; u.pad = share; e.setVertexBytes(&u, length: MemoryLayout<TileU>.stride, index: 1); if history || part || sky || !whole { e.setFragmentBytes(&u, length: MemoryLayout<TileU>.stride, index: 1) }
                e.setVertexBuffer(d.tile.heights, offset: 0, index: 2); e.setFragmentTexture(d.tile.photo, index: 0); e.setFragmentBuffer(d.tile.slopes, offset: 0, index: 2); if history { e.setFragmentTexture(d.tile.ink ?? d.tile.photo, index: 4) }
                let index = d.fine ? index : wide, quarter = d.fine ? self.quarter : quarterWide
                if u.quads == .zero { e.drawIndexedPrimitives(type: .triangle, indexCount: quarter * 4, indexType: .uint16, indexBuffer: index, indexBufferOffset: 0) }
                else { for q in 0..<4 where u.quads[q] < 1 { e.drawIndexedPrimitives(type: .triangle, indexCount: quarter, indexType: .uint16, indexBuffer: index, indexBufferOffset: q * quarter * 2) } }
            } }
    }

    // MARK: measuring (launch with -stats YES; -tour YES flies a fixed path; -nointro YES; -view x,z,far,tilt,turn)
    private lazy var stats = test.bool(forKey: "stats")
    private var gpu: [Double] = [], drawn = 0, gap = 0.0, before = 0.0, since = 0.0, tourStart = 0.0
    private func count(_ now: Double, _ link: CADisplayLink) {
        guard stats else { return }
        if before > 0 { gap = max(gap, now - before) }; before = now; if since == 0 { since = now }
        guard now - since >= 2 else { return }
        var info = task_vm_info_data_t(), n = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        _ = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(n)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &n) } }
        let g = gpu.sorted(), v = camera?.view
        print(String(format: "STATS t=%.0f fps=%.0f worst=%.0fms gpu=%.1f/%.1fms memory=%.0fMB peak=%.0fMB textures=%.0fMB tiles=%d drawn=%d busy=%d far=%.0f", now, Double(drawn) / (now - since), gap * 1000, g.isEmpty ? 0 : g[g.count / 2], g.last ?? 0,
                     Double(info.phys_footprint) / 1048576, Double(info.ledger_phys_footprint_peak) / 1048576, Double(device.currentAllocatedSize) / 1048576, tiles?.count ?? 0, tiles?.draws.count ?? 0, tiles?.busy == true ? 1 : 0, v?.far ?? 0))
        fflush(stdout); gpu = []; drawn = 0; gap = 0; since = now
    }
    private func tour(_ c: Camera, _ now: Double) -> Bool {
        guard test.bool(forKey: "tour"), landed else { return false }; if tourStart == 0 { tourStart = now + 2 }
        let stops = [c.home, Sight(target: SIMD3(8400, 900, 3400), far: 14_000, tilt: 1.1, turn: -1.2), Sight(target: SIMD3(8400, 1000, 3400), far: 1_200, tilt: 1.2, turn: 0.4), Sight(target: SIMD3(-9000, 60, 4000), far: 900, tilt: 0.7, turn: 0.4), Sight(target: SIMD3(-9000, 60, 4000), far: 20_000, tilt: 1.2, turn: 2.4), c.home]
        let t = Float(now - tourStart) / 6; guard t >= 0, t < Float(stops.count - 1) else { return false }
        let a = stops[Int(t)], b = stops[Int(t) + 1], k = smooth(0, 0.85, t - floorf(t)), ta = a.turn, tb = b.turn
        c.set(Sight(target: a.target + (b.target - a.target) * k, far: exp(mixed(Darwin.log(a.far), Darwin.log(b.far), k)), tilt: mixed(a.tilt, b.tilt, k), turn: mixed(ta, tb, k))); return true
    }
}
