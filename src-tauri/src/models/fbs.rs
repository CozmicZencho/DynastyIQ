//! The 138 FBS teams in College Football, with their 2025 conferences, plus the
//! two schools that moved up for 2026 (North Dakota State and Sacramento State).
//!
//! Every new dynasty starts with these teams. Conferences can change during a
//! dynasty (realignment); a team's conference in a given season is kept on
//! `team_season`.

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FbsTeam {
    pub school_name: &'static str,
    pub nickname: &'static str,
    pub abbreviation: &'static str,
    pub conference: &'static str,
}

pub const FBS_TEAM_COUNT: usize = 138;

/// The school name of the generic opponent that stands for every FCS school.
pub const FCS_TEAM_NAME: &str = "FCS";

/// Conferences in the order they are listed in team pickers.
/// The conference of teams with no conference.
pub const INDEPENDENT: &str = "Independent";

pub const CONFERENCES: [&str; 11] = [
    "ACC",
    "American",
    "Big 12",
    "Big Ten",
    "Conference USA",
    "MAC",
    "Mountain West",
    "Pac-12",
    "SEC",
    "Sun Belt",
    "Independent",
];

const fn t(
    school_name: &'static str,
    nickname: &'static str,
    abbreviation: &'static str,
    conference: &'static str,
) -> FbsTeam {
    FbsTeam {
        school_name,
        nickname,
        abbreviation,
        conference,
    }
}

const ACC: &str = "ACC";
const AAC: &str = "American";
const B12: &str = "Big 12";
const B1G: &str = "Big Ten";
const CUSA: &str = "Conference USA";
const MAC: &str = "MAC";
const MW: &str = "Mountain West";
const PAC: &str = "Pac-12";
const SEC: &str = "SEC";
const SBC: &str = "Sun Belt";
const IND: &str = "Independent";

pub const FBS_TEAMS: [FbsTeam; FBS_TEAM_COUNT] = [
    // ACC (17)
    t("Boston College", "Eagles", "BC", ACC),
    t("California", "Golden Bears", "CAL", ACC),
    t("Clemson", "Tigers", "CLEM", ACC),
    t("Duke", "Blue Devils", "DUKE", ACC),
    t("Florida State", "Seminoles", "FSU", ACC),
    t("Georgia Tech", "Yellow Jackets", "GT", ACC),
    t("Louisville", "Cardinals", "LOU", ACC),
    t("Miami", "Hurricanes", "MIA", ACC),
    t("NC State", "Wolfpack", "NCST", ACC),
    t("North Carolina", "Tar Heels", "UNC", ACC),
    t("Pittsburgh", "Panthers", "PITT", ACC),
    t("SMU", "Mustangs", "SMU", ACC),
    t("Stanford", "Cardinal", "STAN", ACC),
    t("Syracuse", "Orange", "SYR", ACC),
    t("Virginia", "Cavaliers", "UVA", ACC),
    t("Virginia Tech", "Hokies", "VT", ACC),
    t("Wake Forest", "Demon Deacons", "WAKE", ACC),
    // American (14)
    t("Army", "Black Knights", "ARMY", AAC),
    t("Charlotte", "49ers", "CLT", AAC),
    t("East Carolina", "Pirates", "ECU", AAC),
    t("Florida Atlantic", "Owls", "FAU", AAC),
    t("Memphis", "Tigers", "MEM", AAC),
    t("Navy", "Midshipmen", "NAVY", AAC),
    t("North Texas", "Mean Green", "UNT", AAC),
    t("Rice", "Owls", "RICE", AAC),
    t("South Florida", "Bulls", "USF", AAC),
    t("Temple", "Owls", "TEM", AAC),
    t("Tulane", "Green Wave", "TULN", AAC),
    t("Tulsa", "Golden Hurricane", "TLSA", AAC),
    t("UAB", "Blazers", "UAB", AAC),
    t("UTSA", "Roadrunners", "UTSA", AAC),
    // Big 12 (16)
    t("Arizona", "Wildcats", "ARIZ", B12),
    t("Arizona State", "Sun Devils", "ASU", B12),
    t("Baylor", "Bears", "BAY", B12),
    t("BYU", "Cougars", "BYU", B12),
    t("Cincinnati", "Bearcats", "CIN", B12),
    t("Colorado", "Buffaloes", "COLO", B12),
    t("Houston", "Cougars", "HOU", B12),
    t("Iowa State", "Cyclones", "ISU", B12),
    t("Kansas", "Jayhawks", "KU", B12),
    t("Kansas State", "Wildcats", "KSU", B12),
    t("Oklahoma State", "Cowboys", "OKST", B12),
    t("TCU", "Horned Frogs", "TCU", B12),
    t("Texas Tech", "Red Raiders", "TTU", B12),
    t("UCF", "Knights", "UCF", B12),
    t("Utah", "Utes", "UTAH", B12),
    t("West Virginia", "Mountaineers", "WVU", B12),
    // Big Ten (18)
    t("Illinois", "Fighting Illini", "ILL", B1G),
    t("Indiana", "Hoosiers", "IU", B1G),
    t("Iowa", "Hawkeyes", "IOWA", B1G),
    t("Maryland", "Terrapins", "UMD", B1G),
    t("Michigan", "Wolverines", "MICH", B1G),
    t("Michigan State", "Spartans", "MSU", B1G),
    t("Minnesota", "Golden Gophers", "MINN", B1G),
    t("Nebraska", "Cornhuskers", "NEB", B1G),
    t("Northwestern", "Wildcats", "NU", B1G),
    t("Ohio State", "Buckeyes", "OSU", B1G),
    t("Oregon", "Ducks", "ORE", B1G),
    t("Penn State", "Nittany Lions", "PSU", B1G),
    t("Purdue", "Boilermakers", "PUR", B1G),
    t("Rutgers", "Scarlet Knights", "RUTG", B1G),
    t("UCLA", "Bruins", "UCLA", B1G),
    t("USC", "Trojans", "USC", B1G),
    t("Washington", "Huskies", "UW", B1G),
    t("Wisconsin", "Badgers", "WIS", B1G),
    // Conference USA (12)
    t("Delaware", "Blue Hens", "DEL", CUSA),
    t("FIU", "Panthers", "FIU", CUSA),
    t("Jacksonville State", "Gamecocks", "JVST", CUSA),
    t("Kennesaw State", "Owls", "KENN", CUSA),
    t("Liberty", "Flames", "LIB", CUSA),
    t("Louisiana Tech", "Bulldogs", "LT", CUSA),
    t("Middle Tennessee", "Blue Raiders", "MTSU", CUSA),
    t("Missouri State", "Bears", "MOST", CUSA),
    t("New Mexico State", "Aggies", "NMSU", CUSA),
    t("Sam Houston", "Bearkats", "SHSU", CUSA),
    t("UTEP", "Miners", "UTEP", CUSA),
    t("Western Kentucky", "Hilltoppers", "WKU", CUSA),
    // MAC (14)
    t("Akron", "Zips", "AKR", MAC),
    t("Ball State", "Cardinals", "BALL", MAC),
    t("Bowling Green", "Falcons", "BGSU", MAC),
    t("Buffalo", "Bulls", "BUFF", MAC),
    t("Central Michigan", "Chippewas", "CMU", MAC),
    t("Eastern Michigan", "Eagles", "EMU", MAC),
    t("Kent State", "Golden Flashes", "KENT", MAC),
    t("Miami (OH)", "RedHawks", "M-OH", MAC),
    t("Northern Illinois", "Huskies", "NIU", MAC),
    t("Ohio", "Bobcats", "OHIO", MAC),
    t("Sacramento State", "Hornets", "SAC", MAC),
    t("Toledo", "Rockets", "TOL", MAC),
    t("UMass", "Minutemen", "MASS", MAC),
    t("Western Michigan", "Broncos", "WMU", MAC),
    // Mountain West (13)
    t("Air Force", "Falcons", "AFA", MW),
    t("Boise State", "Broncos", "BSU", MW),
    t("Colorado State", "Rams", "CSU", MW),
    t("Fresno State", "Bulldogs", "FRES", MW),
    t("Hawaii", "Rainbow Warriors", "HAW", MW),
    t("Nevada", "Wolf Pack", "NEV", MW),
    t("New Mexico", "Lobos", "UNM", MW),
    t("North Dakota State", "Bison", "NDSU", MW),
    t("San Diego State", "Aztecs", "SDSU", MW),
    t("San Jose State", "Spartans", "SJSU", MW),
    t("UNLV", "Rebels", "UNLV", MW),
    t("Utah State", "Aggies", "USU", MW),
    t("Wyoming", "Cowboys", "WYO", MW),
    // Pac-12 (2)
    t("Oregon State", "Beavers", "ORST", PAC),
    t("Washington State", "Cougars", "WSU", PAC),
    // SEC (16)
    t("Alabama", "Crimson Tide", "ALA", SEC),
    t("Arkansas", "Razorbacks", "ARK", SEC),
    t("Auburn", "Tigers", "AUB", SEC),
    t("Florida", "Gators", "FLA", SEC),
    t("Georgia", "Bulldogs", "UGA", SEC),
    t("Kentucky", "Wildcats", "UK", SEC),
    t("LSU", "Tigers", "LSU", SEC),
    t("Mississippi State", "Bulldogs", "MSST", SEC),
    t("Missouri", "Tigers", "MIZ", SEC),
    t("Oklahoma", "Sooners", "OU", SEC),
    t("Ole Miss", "Rebels", "MISS", SEC),
    t("South Carolina", "Gamecocks", "SC", SEC),
    t("Tennessee", "Volunteers", "TENN", SEC),
    t("Texas", "Longhorns", "TEX", SEC),
    t("Texas A&M", "Aggies", "TAMU", SEC),
    t("Vanderbilt", "Commodores", "VAN", SEC),
    // Sun Belt (14)
    t("Appalachian State", "Mountaineers", "APP", SBC),
    t("Arkansas State", "Red Wolves", "ARST", SBC),
    t("Coastal Carolina", "Chanticleers", "CCU", SBC),
    t("Georgia Southern", "Eagles", "GASO", SBC),
    t("Georgia State", "Panthers", "GAST", SBC),
    t("James Madison", "Dukes", "JMU", SBC),
    t("Louisiana", "Ragin' Cajuns", "UL", SBC),
    t("Louisiana-Monroe", "Warhawks", "ULM", SBC),
    t("Marshall", "Thundering Herd", "MRSH", SBC),
    t("Old Dominion", "Monarchs", "ODU", SBC),
    t("South Alabama", "Jaguars", "USA", SBC),
    t("Southern Miss", "Golden Eagles", "USM", SBC),
    t("Texas State", "Bobcats", "TXST", SBC),
    t("Troy", "Trojans", "TROY", SBC),
    // Independent (2)
    t("Notre Dame", "Fighting Irish", "ND", IND),
    t("UConn", "Huskies", "CONN", IND),
];

/// Looks up a team by school name, ignoring case.
pub fn find_fbs_team(school_name: &str) -> Option<&'static FbsTeam> {
    let name = school_name.trim();
    FBS_TEAMS
        .iter()
        .find(|team| team.school_name.eq_ignore_ascii_case(name))
}

#[cfg(test)]
mod tests {
    use std::collections::{HashMap, HashSet};

    use super::*;

    #[test]
    fn school_names_and_abbreviations_are_unique() {
        let schools: HashSet<_> = FBS_TEAMS
            .iter()
            .map(|t| t.school_name.to_lowercase())
            .collect();
        let abbreviations: HashSet<_> = FBS_TEAMS
            .iter()
            .map(|t| t.abbreviation.to_lowercase())
            .collect();
        assert_eq!(schools.len(), FBS_TEAM_COUNT);
        assert_eq!(abbreviations.len(), FBS_TEAM_COUNT);
    }

    #[test]
    fn every_team_is_in_a_listed_conference() {
        let mut sizes: HashMap<&str, usize> = HashMap::new();
        for team in FBS_TEAMS {
            assert!(
                CONFERENCES.contains(&team.conference),
                "{}",
                team.school_name
            );
            *sizes.entry(team.conference).or_default() += 1;
        }
        assert_eq!(sizes["SEC"], 16);
        assert_eq!(sizes["Big Ten"], 18);
        assert_eq!(sizes["ACC"], 17);
        assert_eq!(sizes["Big 12"], 16);
        assert_eq!(sizes.len(), CONFERENCES.len());
    }

    #[test]
    fn teams_are_found_by_school_name() {
        assert_eq!(find_fbs_team(" maryland ").unwrap().nickname, "Terrapins");
        assert!(find_fbs_team("Maryland Terrapins").is_none());
    }
}
