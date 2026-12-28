import SwiftUI
import UIKit
import simd

@main struct WeAreContraCostaApp: App {
    init() { // in a test run (-stats YES) a crash is written to the log and the app just ends, without the system's crash window
        guard UserDefaults.standard.bool(forKey: "stats") else { return }
        for s in [SIGTRAP, SIGILL, SIGABRT, SIGSEGV, SIGBUS, SIGFPE] { signal(s) { n in
            print("CRASH signal \(n)\n" + Thread.callStackSymbols.joined(separator: "\n")); fflush(stdout); _exit(1) } }
    }
    var body: some Scene { WindowGroup { Screen().preferredColorScheme(.dark) } }
}

struct Screen: View {
    @State private var seal: UIImage?
    @State private var landed = false
    @State private var problem: String?
    @State private var home = 0
    var body: some View {
        ZStack(alignment: .topLeading) {
            MapScreen(home: home, seal: $seal, landed: $landed, problem: $problem).ignoresSafeArea()
            if landed, let seal {
                Button { home += 1 } label: { Image(uiImage: seal).resizable().frame(width: 76, height: 76) }
                    .buttonStyle(.plain).accessibilityLabel("Show the whole county").padding(.leading, 10)
            }
            if let problem { Text(problem).multilineTextAlignment(.center).padding().frame(maxWidth: .infinity, maxHeight: .infinity) }
        }.background(Color(red: 16 / 255, green: 20 / 255, blue: 24 / 255).ignoresSafeArea())
    }
}

struct MapScreen: UIViewRepresentable {
    let home: Int; @Binding var seal: UIImage?; @Binding var landed: Bool; @Binding var problem: String?
    final class Memo { var home = 0 }
    func makeCoordinator() -> Memo { Memo() }
    func makeUIView(context: Context) -> MapView {
        let v = MapView(); v.start(seal: { seal = $0 }, landed: { landed = true }, problem: { problem = $0 }); return v
    }
    func updateUIView(_ v: MapView, context: Context) { if context.coordinator.home != home { context.coordinator.home = home; v.renderer?.home() } }
}

/// The map on screen and the fingers on it: one finger moves it; two zoom, turn and, moved up or down together, tilt it; a double tap zooms in.
final class MapView: UIView {
    override class var layerClass: AnyClass { CAMetalLayer.self }
    private(set) var renderer: Renderer?
    /// One tap: the point on screen. The map does nothing with it itself.
    var onTap: ((CGPoint) -> Void)?
    private var link: CADisplayLink?, landed = false
    private enum Two { case unsure, tilt, pinch }
    private var down: [UITouch] = [], two = Two.unsure, first: [CGPoint] = [], track: [(t: Double, p: SIMD2<Float>)] = []

    func start(seal: @escaping (UIImage) -> Void, landed done: @escaping () -> Void, problem: @escaping (String) -> Void) {
        isMultipleTouchEnabled = true
        do { let r = try Renderer(layer as! CAMetalLayer); renderer = r; r.onSeal = seal; r.onProblem = problem; r.onLanded = { [weak self] in self?.landed = true; done() }; r.load() }
        catch { print("start: \(error)"); DispatchQueue.main.async { problem("This iPhone can’t draw the map.") }; return }
        let l = CADisplayLink(target: self, selector: #selector(tick)); l.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 120, preferred: 120); l.add(to: .main, forMode: .common); link = l
        let d = UITapGestureRecognizer(target: self, action: #selector(twice)); d.numberOfTapsRequired = 2; d.cancelsTouchesInView = false; addGestureRecognizer(d)
        let one = UITapGestureRecognizer(target: self, action: #selector(once)); one.require(toFail: d); one.cancelsTouchesInView = false; addGestureRecognizer(one)
        let c = NotificationCenter.default
        c.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.renderer?.lowMemory() } }
        c.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.link?.isPaused = true } }
        c.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in MainActor.assumeIsolated { self?.link?.isPaused = false; self?.renderer?.touch() } }
    }
    @objc private func tick(_ l: CADisplayLink) { renderer?.frame(l) }
    override func layoutSubviews() { super.layoutSubviews(); renderer?.resize(bounds.size, scale: window?.screen.nativeScale ?? 3, insets: window?.safeAreaInsets ?? .zero) }
    override func safeAreaInsetsDidChange() { super.safeAreaInsetsDidChange(); setNeedsLayout() }

    // MARK: fingers
    private func point(_ t: UITouch) -> SIMD2<Float> { let p = t.location(in: self); return SIMD2(Float(p.x), Float(p.y)) }
    private var middle: SIMD2<Float> { down.count > 1 ? (point(down[0]) + point(down[1])) / 2 : point(down[0]) }
    private var gap: SIMD2<Float> { point(down[1]) - point(down[0]) }
    private func grab() { guard landed, !down.isEmpty, let c = renderer?.camera else { return }; two = .unsure; first = down.map { $0.location(in: self) }; track = []; c.grab(middle); renderer?.touch() }
    override func touchesBegan(_ t: Set<UITouch>, with e: UIEvent?) { for x in t where down.count < 2 { down.append(x) }; grab() }
    override func touchesMoved(_ t: Set<UITouch>, with e: UIEvent?) {
        guard landed, !down.isEmpty, t.contains(where: { down.contains($0) }), let c = renderer?.camera else { return }
        renderer?.touch(); let now = CACurrentMediaTime()
        if down.count == 1 { let p = middle; c.move(to: p); track.append((now, p)); track.removeAll { now - $0.t > 0.1 }; return }
        let was = down.map { t -> SIMD2<Float> in let p = t.previousLocation(in: self); return SIMD2(Float(p.x), Float(p.y)) }
        if two == .unsure { // both fingers going the same way, up or down: a tilt. Anything else zooms and turns
            let m = zip(down, first).map { SIMD2(Float($0.location(in: self).x - $1.x), Float($0.location(in: self).y - $1.y)) }, far = max(length(m[0]), length(m[1])); if far < 8 { return }
            let level = abs(gap.y) < abs(gap.x) * 1.2, same = m[0].y * m[1].y > 0 && abs(m[0].y) > abs(m[0].x) * 1.5 && abs(m[1].y) > abs(m[1].x) * 1.5 && min(abs(m[0].y), abs(m[1].y)) > far * 0.35
            two = level && same ? .tilt : .pinch; c.grab(middle); return }
        let a = was[1] - was[0], b = gap
        if two == .tilt { c.tilt(by: ((was[0].y + was[1].y) / 2 - middle.y) * 0.006) }
        else if length(a) > 1, length(b) > 1 { c.pinch(at: middle, scale: length(b) / length(a), turn: remainder(atan2(b.y, b.x) - atan2(a.y, a.x), 2 * .pi)) }
    }
    override func touchesEnded(_ t: Set<UITouch>, with e: UIEvent?) {
        let one = down.count == 1, p = down.isEmpty ? .zero : middle; down.removeAll { t.contains($0) }
        guard landed, let c = renderer?.camera else { return }
        if down.isEmpty { if one, let a = track.first, let b = track.last, b.t - a.t > 0.02, CACurrentMediaTime() - b.t < 0.05 { c.letGo(speed: (b.p - a.p) / Float(b.t - a.t), at: p) }; track = []; renderer?.touch() }
        else { grab() }
    }
    override func touchesCancelled(_ t: Set<UITouch>, with e: UIEvent?) { down.removeAll { t.contains($0) }; track = [] }
    @objc private func once(_ g: UITapGestureRecognizer) { if landed { onTap?(g.location(in: self)) } }
    @objc private func twice(_ g: UITapGestureRecognizer) { guard landed else { return }; let p = g.location(in: self); renderer?.camera?.zoom(at: SIMD2(Float(p.x), Float(p.y)), by: 2.5); renderer?.touch() }
}
