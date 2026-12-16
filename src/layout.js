// Dimensions shared by the app and the tests.
export const MARS_DECK = { Z: 26, Zi: 22, m: 0.1, y0: 0.6, ballR: 0.28, centralTubeR: 0.2 };
export const EARTH_R = 0.34;

/** Coaxial tubes and the Earth post for the decks built so far. */
export function columnLayout(deck) {
  return {
    tubes: [
      { name: '均轮驱动管', body: 'carrier', rIn: 0.21, rOut: 0.34, top: deck.carrierTop },
      { name: '中心轮驱动管', body: 'central', rIn: 0.1, rOut: 0.2, top: deck.centralTop },
    ],
    earthY: deck.ballY,
    earthR: EARTH_R,
  };
}
