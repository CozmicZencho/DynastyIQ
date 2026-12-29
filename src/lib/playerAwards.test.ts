import { describe, expect, it } from "vitest";

import { AWARDS, awardName, awardsByPlayer, winnerName } from "./playerAwards";

describe("player awards", () => {
  it("lists each award once, Heisman first", () => {
    expect(new Set(AWARDS.map((a) => a.key)).size).toBe(AWARDS.length);
    expect(AWARDS[0].name).toBe("Heisman Trophy");
  });

  it("names awards, and keeps a key it doesn't know", () => {
    expect(awardName("biletnikoff")).toBe("Biletnikoff Award");
    expect(awardName("gone")).toBe("gone");
  });

  it("groups awards by winner in the order given", () => {
    const won = (award: string, playerId: number) => ({
      award,
      playerId,
      firstName: null,
      lastName: "X",
      position: null,
    });
    const found = awardsByPlayer([won("heisman", 1), won("butkus", 2), won("davey_obrien", 1)]);
    expect(found.get(1)).toEqual(["Heisman Trophy", "Davey O'Brien Award"]);
    expect(found.get(2)).toEqual(["Dick Butkus Award"]);
    expect(awardsByPlayer(null).size).toBe(0);
  });

  it("writes a winner's name", () => {
    expect(winnerName({ firstName: "Alex", lastName: "Lopez" })).toBe("Alex Lopez");
    expect(winnerName({ firstName: null, lastName: "Lopez" })).toBe("Lopez");
  });
});
