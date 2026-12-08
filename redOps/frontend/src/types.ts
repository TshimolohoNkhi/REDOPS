// These types match the data Rust sends to and receives from the screen.
export type EnvironmentKind = "development" | "staging";
export type TargetKind = "localService" | "host" | "network";
export type ScanTrigger = "manual" | "onChange" | "onCommit" | "onPush" | "daily";
export type ScanProfile = "focused" | "full";
export type AssessmentStatus = "draft" | "planned" | "completed";

export type AssessmentTarget = {
  kind: TargetKind;
  address: string;
  port: number | null;
};

export type AssessmentEnvironment = {
  kind: EnvironmentKind;
  targets: AssessmentTarget[];
  trigger: ScanTrigger;
  profile: ScanProfile;
};

// One assessment is a project. It can have Development and Staging settings.
export type Assessment = {
  id: string;
  name: string;
  environments: AssessmentEnvironment[];
  status: AssessmentStatus;
  authorizationConfirmed: boolean;
};

// This is the information the screen sends to the Rust create command.
export type CreateAssessmentRequest = Omit<Assessment, "id" | "status">;

export type ScanRun = {
  id: string;
  assessmentId: string;
  environment: EnvironmentKind;
  target: string;
  port: number;
  outcome: "open" | "closed" | "timedOut" | "unreachable";
  durationMs: number;
  createdAt: number;
};

export type DiscoveredPort = {
  port: number;
  outcome: "open" | "closed" | "timedOut" | "unreachable";
  durationMs: number;
};

export type HostDiscoveryRun = {
  id: string;
  assessmentId: string;
  environment: EnvironmentKind;
  target: string;
  results: DiscoveredPort[];
  createdAt: number;
};

export type DiscoveredHost = {
  address: string;
  responded: boolean;
  results: DiscoveredPort[];
};

export type NetworkDiscoveryRun = {
  id: string;
  assessmentId: string;
  environment: EnvironmentKind;
  range: string;
  addressesChecked: number;
  hosts: DiscoveredHost[];
  createdAt: number;
};

export const environmentLabel: Record<EnvironmentKind, string> = {
  development: "Development",
  staging: "Staging",
};

export const triggerLabel: Record<ScanTrigger, string> = {
  manual: "Manual",
  onChange: "After each change",
  onCommit: "After each commit",
  onPush: "After each push",
  daily: "Daily",
};

export function targetLabel(target: AssessmentTarget): string {
  if (target.kind === "network") return target.address;
  return target.port ? `${target.address}:${target.port}` : target.address;
}
