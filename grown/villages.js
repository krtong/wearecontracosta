// Two Native villages. Their places are moved 500 to 900 m on purpose and stand for no real site; house count, sizes and layout are estimates.
// E, N: middle (UTM 10N meters). long, short, turn: the trodden oval, half its length and width, and which way it points (degrees from north).
// houses: [meters east, meters south, radius, which way the door faces]
export const VILLAGES = [
  { E: 556910, N: 4.20189e+06, long: 50, short: 36, turn: 19.1, houses: [[-17.8,-24.2,2.39,71],[-8.9,19.6,2.84,83],[-19.6,27.6,2.78,65],[4.4,-38.2,3.25,96],[15.1,0.9,2.44,101],[21.5,-15.8,2.35,91],[2.8,22.4,2.88,97],[12.1,-26.8,2.63,62],[-9.7,-4.2,3.01,75],[-6.6,-14.7,2.11,52],[2.7,-22.7,3.15,99],[-3.8,31.7,2.43,92],[8.2,-9.8,3.07,73]] },
  { E: 560240, N: 4.20073e+06, long: 50, short: 36, turn: 151, houses: [[7.4,-11.0,2.82,103],[10.9,29.9,2.81,129],[-16.6,-13.8,2.85,84],[1.0,-30.6,2.67,128],[-18.0,5.2,2.2,63],[9.2,9.6,2.81,92],[-1.3,11.7,3.19,100],[-5.8,-14.5,3.03,100],[21.8,37.6,2.96,67],[20.6,-24.6,2.94,111],[-10.7,26.4,2.21,105],[-28.9,-10.8,2.47,51],[25.1,18.5,2.13,118],[26.9,4.4,2.15,61]] },
];
export const TROD = { color: [101, 89, 73], edge: .42, bare: .95 }; // trampled earth: its color, how ragged its rim is, how few plants are left
