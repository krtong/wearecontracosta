import SwiftUI

/// The top of the screen: the seal with its gold band of tabs, the era's name, and the Key and Layers buttons.
struct TopBar: View {
    let board: Board, seal: UIImage
    var body: some View {
        ZStack(alignment: .topLeading) {
            HStack(alignment: .top, spacing: 6) {
                if let e = board.era { VStack(alignment: .leading, spacing: 1) {
                    Text(e.title.uppercased()).font(Look.sans(12, bold: true)).tracking(0.6).lineLimit(2).minimumScaleFactor(0.8)
                    Text(e.line).font(Look.mono(12)).foregroundStyle(Look.color(0xc9d1d9)).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                }.padding(.horizontal, 9).padding(.vertical, 4).frame(minHeight: 40).panel().accessibilityElement(children: .combine).accessibilityHidden(board.rewinding).opacity(board.rewinding ? 0 : 1).animation(board.rewinding ? nil : .easeInOut(duration: 1.8), value: board.rewinding) }
                Spacer(minLength: 0)
                Pickers(board: board)
            }.padding(.leading, 54).padding(.trailing, 6).padding(.top, 2).opacity(board.menu ? 0 : 1).allowsHitTesting(!board.menu).accessibilityHidden(board.menu)
            if board.picker != nil, !board.menu { PickerList(board: board).padding(.horizontal, 6).padding(.top, 48).padding(.bottom, 64) }
            VStack(alignment: .leading, spacing: 0) {
                band.padding(.leading, 28).padding(.trailing, 6).padding(.top, 2)
                if board.menu, let t = board.drop { Hang(at: t == .news ? 54 : 180) { list(t) }.padding(.horizontal, 6).padding(.bottom, 64) }
            }.mask(alignment: .leading) { Rectangle().padding(.bottom, -2000).scaleEffect(x: board.menu ? 1 : 0, anchor: .leading) }.allowsHitTesting(board.menu).accessibilityHidden(!board.menu)
            Button { board.tapSeal() } label: { Image(uiImage: seal).resizable().frame(width: 44, height: 44).shadow(color: .black.opacity(0.6), radius: 1.5, y: 1) }
                .buttonStyle(.plain).padding(.leading, 6).accessibilityLabel("Menu, and back to the whole county")
        }.foregroundStyle(Look.text).animation(.easeOut(duration: 0.26), value: board.menu)
    }
    private var band: some View {
        HStack(spacing: 0) { ForEach(Board.Tab.allCases, id: \.self) { t in
            Button { board.tapTab(t) } label: {
                Text(t.rawValue).font(Look.serif(14.5)).foregroundStyle(board.tab == t ? Look.color(0x241703) : Look.engraved).shadow(color: Look.color(0xfff0c8).opacity(0.55), radius: 0, y: 1)
                    .frame(maxWidth: .infinity, minHeight: 40).background(board.tab == t ? Look.color(0x4a2e0a).opacity(0.24) : board.drop == t ? Look.color(0xfff4d2).opacity(0.38) : .clear).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityAddTraits(board.tab == t ? .isSelected : [])
        } }.padding(.leading, 26).padding(.trailing, 6)
            .background(Look.gold).clipShape(UnevenRoundedRectangle(bottomLeadingRadius: 14, bottomTrailingRadius: 14, topTrailingRadius: 14)).overlay(UnevenRoundedRectangle(bottomLeadingRadius: 14, bottomTrailingRadius: 14, topTrailingRadius: 14).strokeBorder(Look.rim, lineWidth: 1.5)).shadow(color: .black.opacity(0.5), radius: 3.5, y: 2)
    }
    private func list(_ t: Board.Tab) -> some View {
        Rows(rows: board.menuRows(t), size: 15, on: Look.color(0xd6b266).opacity(0.34), note: Look.color(0xb9a985), wheel: false) { board.choose(t, $0) }
            .foregroundStyle(Look.color(0xf3ead6)).background(Look.color(0x100e0b).opacity(0.95)).clipShape(UnevenRoundedRectangle(bottomLeadingRadius: 11, bottomTrailingRadius: 11)).overlay(UnevenRoundedRectangle(bottomLeadingRadius: 11, bottomTrailingRadius: 11).strokeBorder(Look.color(0xb8924e), lineWidth: 1.5))
    }
}

/// A list to pick one row from; it scrolls when it is taller than the space.
struct Rows: View {
    let rows: [Board.Row], size: CGFloat, on: Color, note: Color, wheel: Bool, pick: (String) -> Void // wheel: the "all" row has a sign of its own
    var body: some View {
        ViewThatFits(in: .vertical) { stack; ScrollView { stack } }
    }
    private var stack: some View { VStack(alignment: .leading, spacing: 0) { ForEach(rows) { r in
        Button { pick(r.id) } label: { HStack(spacing: 9) {
            if r.color != nil || r.id == "" && wheel { Swatch(color: r.color) }
            Text(r.name).multilineTextAlignment(.leading); Spacer(minLength: 14); Text(r.note).font(Look.sans(13)).foregroundStyle(note)
        }.font(Look.sans(size)).padding(.horizontal, 10).padding(.vertical, 6).frame(minHeight: 40).background(r.chosen ? on : .clear, in: RoundedRectangle(cornerRadius: 7)).contentShape(Rectangle()) }
            .buttonStyle(.plain).accessibilityAddTraits(r.chosen ? .isSelected : [])
    } }.padding(5) }
}

/// Top right: Key (a dot's color by topic, and one topic at a time) and Layers (what else lies on the map).
struct Pickers: View {
    let board: Board
    var body: some View {
        HStack(spacing: 6) {
            let r = board.topicRows.first { $0.chosen }
            button(.key) { Swatch(color: r?.color); Text(board.topic == "" ? "Key" : r?.name ?? "Key").lineLimit(1) }.accessibilityLabel("Color key")
            button(.layers) { Text("Layers") }.accessibilityLabel("Map layers")
        }
    }
    private func button<L: View>(_ p: Board.Picker, @ViewBuilder _ l: () -> L) -> some View {
        Button { board.picker = board.picker == p ? nil : p } label: { HStack(spacing: 6) { l() }.font(Look.sans(13.5)).padding(.horizontal, 12).frame(maxWidth: 150).frame(height: 40).fixedSize(horizontal: true, vertical: false).panel() }.buttonStyle(.plain)
    }
}

/// The list under Key or Layers, at the right edge.
struct PickerList: View {
    let board: Board
    var body: some View {
        Hang(at: .infinity) {
            if board.picker == .key { Rows(rows: board.topicRows, size: 14.5, on: .white.opacity(0.13), note: Look.quiet, wheel: true) { board.pick(topic: $0) }.panel() }
            else { VStack(alignment: .leading, spacing: 0) { ForEach(board.layerRows, id: \.name) { r in let on = board.on(r.layer)
                Button { board.toggle(r.layer) } label: { HStack { Text(r.name); Spacer(minLength: 14); Text(on ? "on" : "off").font(Look.sans(13)).foregroundStyle(Look.quiet) }
                    .font(Look.sans(14.5)).padding(.horizontal, 10).frame(minHeight: 40).background(on ? .white.opacity(0.13) : .clear, in: RoundedRectangle(cornerRadius: 7)).contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
            } }.padding(5).panel() }
        }
    }
}

/// Hangs a list as wide as its longest row at a given distance from the left, or further left where it would leave the screen.
struct Hang: Layout {
    let at: CGFloat
    private func size(_ p: ProposedViewSize, _ v: LayoutSubview) -> CGSize { let w = min(v.sizeThatFits(.unspecified).width.rounded(.up), p.width ?? .infinity); return CGSize(width: w, height: v.sizeThatFits(ProposedViewSize(width: w, height: p.height)).height) }
    func sizeThatFits(proposal p: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { guard let v = subviews.first else { return .zero }; let s = size(p, v); return CGSize(width: p.width ?? s.width, height: s.height) }
    func placeSubviews(in b: CGRect, proposal p: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let v = subviews.first else { return }; let s = size(ProposedViewSize(width: b.width, height: p.height), v); v.place(at: CGPoint(x: b.minX + max(0, min(at, b.width - s.width)), y: b.minY), proposal: ProposedViewSize(s)) }
}
