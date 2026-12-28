import SwiftUI

/// The whole screen: the map, its pins and names, and the panels over it.
struct Screen: View {
    @State private var board = Board()
    @State private var seal: UIImage?
    @State private var landed = false
    @State private var problem: String?
    init() { Look.registerFonts() }
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .topLeading) {
                MapScreen(board: board, seal: $seal, landed: $landed, problem: $problem).ignoresSafeArea()
                if landed, let seal {
                    VStack(spacing: 6) {
                        Spacer(minLength: 0)
                        if let s = board.open { Card(board: board, story: s, most: (g.size.height + g.safeAreaInsets.top + g.safeAreaInsets.bottom) * 0.36) }
                        TimeBar(board: board)
                    }.padding(.horizontal, 6).padding(.bottom, 6)
                    TopBar(board: board, seal: seal).padding(.top, 6)
                }
                if let problem { Text(problem).multilineTextAlignment(.center).padding().frame(maxWidth: .infinity, maxHeight: .infinity) }
            }
        }.background(Color(red: 16 / 255, green: 20 / 255, blue: 24 / 255).ignoresSafeArea()).dynamicTypeSize(.large)
            .onChange(of: landed) { if landed { board.greet() } }
    }
}

/// The map view with the pins and names over it, joined to the board.
struct MapScreen: UIViewRepresentable {
    let board: Board; @Binding var seal: UIImage?; @Binding var landed: Bool; @Binding var problem: String?
    final class Holder { var overlay: Overlay? }
    func makeCoordinator() -> Holder { Holder() }
    func makeUIView(context: Context) -> UIView {
        let v = MapView(), all = UIView(), names = Names(frame: .zero), holder = context.coordinator
        for s in [v, names] as [UIView] { s.autoresizingMask = [.flexibleWidth, .flexibleHeight]; all.addSubview(s) }
        names.isHidden = true
        v.start(seal: { seal = $0 }, landed: { [weak v, weak names] in landed = true; names?.isHidden = false; guard let v, let names, let r = v.renderer else { return }
            let o = Overlay(board, r, names); holder.overlay = o; board.renderer = r; v.onTap = { [weak o] in o?.tap($0) }; o.changed(); Test.run(board) }, problem: { problem = $0 })
        board.load(); return all
    }
    func updateUIView(_ v: UIView, context: Context) {}
}

/// For taking pictures of a given state: launch with -tab History -year 1850 -story <id> -full YES -menu YES -list key, after -nointro YES.
/// History then opens without its animation; -rewind YES plays it, and -rewindat 0.5 stops it halfway.
@MainActor private enum Test {
    static func run(_ b: Board) {
        let d = UserDefaults.standard; guard ["tab", "year", "story", "menu", "list"].contains(where: { d.string(forKey: $0) != nil }) else { return }
        let given = d.string(forKey: "view") != nil ? b.renderer?.camera?.view : nil
        Task { while b.stories == nil { try? await Task.sleep(for: .milliseconds(100)) }; b.fold()
            if let t = d.string(forKey: "tab").flatMap(Board.Tab.init) { if d.bool(forKey: "rewind") { while b.renderer?.canRewind != true { try? await Task.sleep(for: .milliseconds(100)) }; try? await Task.sleep(for: .seconds(1)) }; b.show(t) }
            if let y = d.string(forKey: "year").flatMap(Double.init) { b.set(y) }
            if let i = d.string(forKey: "story"), let s = b.stories.flatMap({ s in (s.news + s.events + s.sites).first { $0.id == i } }) { b.show(s.kind == .issue ? .news : .history); b.select(s); b.full = d.bool(forKey: "full") }
            if let m = d.string(forKey: "menu") { b.menu = true; b.drop = Board.Tab(rawValue: m) }
            if let l = d.string(forKey: "list") { b.picker = l == "layers" ? .layers : .key }
            if let v = given { try? await Task.sleep(for: .seconds(2)); b.renderer?.camera?.set(v); b.renderer?.touch() } }
    }
}
