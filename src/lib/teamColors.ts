/**
 * School colors for the 138 FBS teams in `src-tauri/src/models/fbs.rs`, keyed by the same school names.
 *
 * Each school has a primary and a secondary color, as its athletics department lists them. The app turns them into
 * a readable theme with `teamTheme` in `lib/teamTheme.ts`; the user can override them in Settings. A school added
 * to `fbs.rs` needs a line here too (`teamColors.test.ts` checks).
 */

export interface TeamColors {
  /** `#rrggbb`. */
  primary: string;
  /** `#rrggbb`. */
  secondary: string;
}

function c(primary: string, secondary: string): TeamColors {
  return { primary, secondary };
}

export const SCHOOL_COLORS: Readonly<Record<string, TeamColors>> = {
  // ACC
  "Boston College": c("#8a100b", "#b29d6c"),
  California: c("#003262", "#fdb515"),
  Clemson: c("#f56600", "#522d80"),
  Duke: c("#00539b", "#ffffff"),
  "Florida State": c("#782f40", "#ceb888"),
  "Georgia Tech": c("#b3a369", "#003057"),
  Louisville: c("#ad0000", "#000000"),
  Miami: c("#f47321", "#005030"),
  "NC State": c("#cc0000", "#000000"),
  "North Carolina": c("#7bafd4", "#13294b"),
  Pittsburgh: c("#003594", "#ffb81c"),
  SMU: c("#cc0035", "#354ca1"),
  Stanford: c("#8c1515", "#ffffff"),
  Syracuse: c("#f76900", "#002d72"),
  Virginia: c("#232d4b", "#f84c1e"),
  "Virginia Tech": c("#861f41", "#e5751f"),
  "Wake Forest": c("#9e7e38", "#000000"),

  // American
  Army: c("#000000", "#d3bc8d"),
  Charlotte: c("#005035", "#a49665"),
  "East Carolina": c("#592a8a", "#fdc82f"),
  "Florida Atlantic": c("#003366", "#cc0000"),
  Memphis: c("#003087", "#898d8d"),
  Navy: c("#00205b", "#c5b783"),
  "North Texas": c("#00853e", "#000000"),
  Rice: c("#00205b", "#c1c6c8"),
  "South Florida": c("#006747", "#cfc493"),
  Temple: c("#9d2235", "#ffffff"),
  Tulane: c("#006747", "#418fde"),
  Tulsa: c("#002d72", "#c8102e"),
  UAB: c("#1e6b52", "#f4c300"),
  UTSA: c("#0c2340", "#f15a22"),

  // Big 12
  Arizona: c("#cc0033", "#003366"),
  "Arizona State": c("#8c1d40", "#ffc627"),
  Baylor: c("#154734", "#ffb81c"),
  BYU: c("#002e5d", "#ffffff"),
  Cincinnati: c("#e00122", "#000000"),
  Colorado: c("#cfb87c", "#000000"),
  Houston: c("#c8102e", "#ffffff"),
  "Iowa State": c("#c8102e", "#f1be48"),
  Kansas: c("#0051ba", "#e8000d"),
  "Kansas State": c("#512888", "#ffffff"),
  "Oklahoma State": c("#ff7300", "#000000"),
  TCU: c("#4d1979", "#a3a9ac"),
  "Texas Tech": c("#cc0000", "#000000"),
  UCF: c("#ffc904", "#000000"),
  Utah: c("#be0000", "#ffffff"),
  "West Virginia": c("#002855", "#eaaa00"),

  // Big Ten
  Illinois: c("#e84a27", "#13294b"),
  Indiana: c("#990000", "#ffffff"),
  Iowa: c("#ffcd00", "#000000"),
  Maryland: c("#e03a3e", "#ffd520"),
  Michigan: c("#00274c", "#ffcb05"),
  "Michigan State": c("#18453b", "#ffffff"),
  Minnesota: c("#7a0019", "#ffcc33"),
  Nebraska: c("#d00000", "#f5f1e7"),
  Northwestern: c("#4e2a84", "#ffffff"),
  "Ohio State": c("#bb0000", "#666666"),
  Oregon: c("#154733", "#fee123"),
  "Penn State": c("#041e42", "#ffffff"),
  Purdue: c("#ceb888", "#000000"),
  Rutgers: c("#cc0033", "#5f6a72"),
  UCLA: c("#2774ae", "#ffd100"),
  USC: c("#990000", "#ffc72c"),
  Washington: c("#4b2e83", "#b7a57a"),
  Wisconsin: c("#c5050c", "#ffffff"),

  // Conference USA
  Delaware: c("#00539f", "#ffd200"),
  FIU: c("#081e3f", "#b6862c"),
  "Jacksonville State": c("#cc0000", "#ffffff"),
  "Kennesaw State": c("#fdbb30", "#0b1315"),
  Liberty: c("#002d62", "#c41230"),
  "Louisiana Tech": c("#002f8b", "#e31b23"),
  "Middle Tennessee": c("#0066cc", "#ffffff"),
  "Missouri State": c("#5e0009", "#ffffff"),
  "New Mexico State": c("#8c0b42", "#ffffff"),
  "Sam Houston": c("#f76800", "#ffffff"),
  UTEP: c("#ff8200", "#041e42"),
  "Western Kentucky": c("#c8102e", "#ffffff"),

  // MAC
  Akron: c("#041e42", "#a89968"),
  "Ball State": c("#ba0c2f", "#ffffff"),
  "Bowling Green": c("#fe5000", "#4f2c1d"),
  Buffalo: c("#005bbb", "#ffffff"),
  "Central Michigan": c("#6a0032", "#ffc82e"),
  "Eastern Michigan": c("#006633", "#ffffff"),
  "Kent State": c("#002664", "#eaab00"),
  "Miami (OH)": c("#c3142d", "#ffffff"),
  "Northern Illinois": c("#ba0c2f", "#000000"),
  Ohio: c("#00694e", "#ffffff"),
  "Sacramento State": c("#043927", "#c4b581"),
  Toledo: c("#15397f", "#ffce00"),
  UMass: c("#881c1c", "#ffffff"),
  "Western Michigan": c("#6c4023", "#b5a167"),

  // Mountain West
  "Air Force": c("#003087", "#8a8d8f"),
  "Boise State": c("#0033a0", "#d64309"),
  "Colorado State": c("#1e4d2b", "#c8c372"),
  "Fresno State": c("#db0032", "#002e6d"),
  Hawaii: c("#024731", "#ffffff"),
  Nevada: c("#003366", "#807f84"),
  "New Mexico": c("#ba0c2f", "#a7a8aa"),
  "North Dakota State": c("#0a5640", "#ffc82e"),
  "San Diego State": c("#a6192e", "#000000"),
  "San Jose State": c("#0055a2", "#e5a823"),
  UNLV: c("#cf0a2c", "#666666"),
  "Utah State": c("#0f2439", "#a2aaad"),
  Wyoming: c("#492f24", "#ffc425"),

  // Pac-12
  "Oregon State": c("#dc4405", "#000000"),
  "Washington State": c("#981e32", "#5e6a71"),

  // SEC
  Alabama: c("#9e1b32", "#ffffff"),
  Arkansas: c("#9d2235", "#ffffff"),
  Auburn: c("#0c2340", "#e87722"),
  Florida: c("#0021a5", "#fa4616"),
  Georgia: c("#ba0c2f", "#000000"),
  Kentucky: c("#0033a0", "#ffffff"),
  LSU: c("#461d7c", "#fdd023"),
  "Mississippi State": c("#660000", "#ffffff"),
  Missouri: c("#f1b82d", "#000000"),
  Oklahoma: c("#841617", "#fdf9d8"),
  "Ole Miss": c("#ce1126", "#14213d"),
  "South Carolina": c("#73000a", "#000000"),
  Tennessee: c("#ff8200", "#ffffff"),
  Texas: c("#bf5700", "#ffffff"),
  "Texas A&M": c("#500000", "#ffffff"),
  Vanderbilt: c("#cfae70", "#000000"),

  // Sun Belt
  "Appalachian State": c("#222222", "#ffcc00"),
  "Arkansas State": c("#cc092f", "#000000"),
  "Coastal Carolina": c("#006f71", "#a27752"),
  "Georgia Southern": c("#011e41", "#a3aaae"),
  "Georgia State": c("#0039a6", "#c60c30"),
  "James Madison": c("#450084", "#cbb677"),
  Louisiana: c("#ce181e", "#ffffff"),
  "Louisiana-Monroe": c("#800029", "#bd955a"),
  Marshall: c("#00b140", "#ffffff"),
  "Old Dominion": c("#003057", "#7c878e"),
  "South Alabama": c("#00205b", "#bf0d3e"),
  "Southern Miss": c("#ffab00", "#000000"),
  "Texas State": c("#501214", "#8d734a"),
  Troy: c("#8a2432", "#b3b5b8"),

  // Independent
  "Notre Dame": c("#0c2340", "#c99700"),
  UConn: c("#000e2f", "#ffffff"),
};

/** The school's colors, or null for a school DynastyIQ has no colors for (the FCS opponent, a team the user added). */
export function schoolColors(schoolName: string): TeamColors | null {
  return SCHOOL_COLORS[schoolName] ?? null;
}
