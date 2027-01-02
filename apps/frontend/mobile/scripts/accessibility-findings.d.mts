type Finding = { screen: string; theme: string; check: string; id: string; label: string; type: string; frame: string; message: string };
type Exception = { platform: string; screen: string; check: string; id: string; label: string; reason: string };

export function judgeFindings(platform: "android" | "ios", findings: Finding[], exceptions: Exception[]): {
  failed: (Finding & { problem: string })[];
  excepted: Finding[];
  reported: Finding[];
  unused: Exception[];
};

export function describeFinding(finding: Finding & { problem?: string }): string;
