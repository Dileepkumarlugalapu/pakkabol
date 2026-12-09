import { DemoScenario } from '../engine/demoScenarios';

interface ScenarioGalleryProps {
  scenarios: DemoScenario[];
  activeScenarioId: string | null;
  onLoad: (scenario: DemoScenario) => void;
}

export function ScenarioGallery({ scenarios, activeScenarioId, onLoad }: ScenarioGalleryProps) {
  return (
    <section aria-label="Scenario gallery" className="gallery">
      <div className="gallery-head">
        <h2>Pick a trap — one tap loads it</h2>
        <span className="gallery-note">Scripted scenarios, clearly labelled. Then change any word and watch the gate react.</span>
      </div>
      <div className="gallery-grid">
        {scenarios.map((scenario) => (
          <article
            key={scenario.id}
            className={`gallery-card ${activeScenarioId === scenario.id ? 'gallery-card-active' : ''}`}
          >
            <strong>{scenario.title}</strong>
            {scenario.trapLabel && <p className="gallery-trap">{scenario.trapLabel}</p>}
            <div className="gallery-meta">
              {scenario.customerLang && <span className="tag">Customer {scenario.customerLang}</span>}
              {scenario.technicianLang && <span className="tag">Technician {scenario.technicianLang}</span>}
              {!scenario.customerLang && !scenario.technicianLang && <span className="tag">English en-IN</span>}
            </div>
            <button
              type="button"
              className="btn gallery-load"
              aria-label={`Load scenario ${scenario.title}`}
              onClick={() => onLoad(scenario)}
            >
              {activeScenarioId === scenario.id ? 'Loaded — reload' : 'Load scenario'}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
