export interface DemoScenario {
  id: string;
  title: string;
  customerTranscript: string;
  technicianTranscript: string;
  sampleResolutionNote: string;
}

export const FROZEN_KITCHEN_PIPE_DEMO: DemoScenario = {
  id: 'kitchen-pipe-leak',
  title: 'Kitchen Leaking Pipe Repair (Primary Demo)',
  customerTranscript:
    "Replace the leaking pipe. Don't cut the granite. I want the total including parts under ₹1,500. Any extra work, ask me first.",
  technicianTranscript:
    "I can replace the pipe. Granite may need cutting. ₹1,500 is labour only, parts extra. If needed, I'll replace other fittings too.",
  sampleResolutionNote:
    'Agreed: ₹1,800 maximum including parts; no granite cutting without separate approval; extra work requires prior customer approval.',
};
