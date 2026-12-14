export interface ReferenceSource {
  id: string;
  title: string;
  url: string;
  use: string;
}

export const REFERENCE_SOURCES: ReferenceSource[] = [
  {
    id: "psg",
    title: "PSG Dover — Centrifugal Pump Troubleshooting Guide",
    url: "https://www.psgdover.com/blackmer/news/article/2022/05/04/centrifugal-pump-troubleshooting-guide",
    use: "Troubleshooting symptoms and possible causes for vibration, noise, flow, pressure, leakage, overheating, and cavitation.",
  },
  {
    id: "emerson",
    title: "Emerson — Pumps",
    url: "https://www.emerson.com/en-us/industries/automation/chemical/pumps",
    use: "Vibration and pressure are reference signals for cavitation detection.",
  },
  {
    id: "pumps-systems",
    title: "Pumps & Systems — Pump Troubleshooting: Problems and Failures",
    url: "https://www.pumpsandsystems.com/pump-troubleshooting-problems-and-failures",
    use: "Root-cause investigation and sudden-versus-gradual failure framing.",
  },
  {
    id: "mckee",
    title: "McKee et al. (2011) — A Review of Major Centrifugal Pump Failure Modes",
    url: "https://espace.curtin.edu.au/bitstream/handle/20.500.11937/28560/159989_38214_icoms%20-%20paper%2032%20-%20k%20mckee.pdf?sequence=2",
    use: "Failure categories only: hydraulic, mechanical, and other failures.",
  },
  {
    id: "fabrico",
    title: "Fabrico — ISO 20816 Vibration Severity Zones",
    url: "https://www.fabrico.io/blog/iso-20816-vibration-severity-zones/",
    use: "Secondary reference for the displayed rigid-support vibration zone examples and baseline-change heuristic.",
  },
];
