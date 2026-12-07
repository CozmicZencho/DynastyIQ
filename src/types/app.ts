/**
 * Information about the running application, returned by the Rust
 * `get_app_info` command. Field names match the Rust `AppInfo` struct.
 */
export interface AppInfo {
  name: string;
  version: string;
  /** Where DynastyIQ keeps its database and screenshots. */
  dataDir: string;
  /** Where DynastyIQ writes its log files. */
  logDir: string;
  os: string;
  arch: string;
}
