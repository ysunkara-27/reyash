import { generate, optimizeSet } from './optimizer';

type Local = { action: 'local'; args: Parameters<typeof generate> };
type Global = { action: 'global'; args: Parameters<typeof optimizeSet> };
export type Request = Local | Global;
export type Result = { action: 'local'; value: ReturnType<typeof generate> } |
  { action: 'global'; value: ReturnType<typeof optimizeSet> } | { action: 'error'; message: string };
self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    const result: Result = data.action === 'local' ? { action:'local',value:generate(...data.args) } :
      { action:'global',value:optimizeSet(...data.args) };
    self.postMessage(result);
  } catch (error) {
    self.postMessage({ action:'error',message:error instanceof Error ? error.message : 'Optimization failed.' } as Result);
  }
};
