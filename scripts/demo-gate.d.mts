export function startDemoGate(options: {
  port: number;
  apiPort: number;
  controlPort: number;
  setRealtimeOnline: (online: boolean) => void;
}): Promise<{ stop(): Promise<void> }>;
