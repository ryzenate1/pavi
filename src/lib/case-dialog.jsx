import React, { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { animate } from 'motion/mini';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from 'motion/react';

const ease = [0.22, 1, 0.36, 1];

function CaseStudies({ selection, opener }) {
  const [active, setActive] = useState(selection);
  const dialog = useRef(null);
  const destination = useRef(null);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    if (!active) return;
    if (!dialog.current.open) dialog.current.showModal();
    const target = destination.current;
    const final = target.getBoundingClientRect();
    if (!reduced && final.width && final.height) {
      const from = active.rect;
      const animation = animate(target, {
        transform: [
          'translate(' + (from.left - final.left) + 'px,' + (from.top - final.top) + 'px) scale(' + from.width / final.width + ',' + from.height / final.height + ')',
          'translate(0px,0px) scale(1,1)',
        ],
        opacity: [0.64, 1],
      }, { duration: 0.65, ease });
      return () => animation.stop();
    }
  }, [active, reduced]);

  const close = () => setActive(null);
  function finishClose() {
    dialog.current.close();
    opener.focus({ preventScroll: true });
  }

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
      <dialog data-lenis-prevent ref={dialog} className="case-dialog" aria-label={active?.project.title || 'Case study'}
        onCancel={event => { event.preventDefault(); close(); }}
        onClick={event => { if (event.target === dialog.current) close(); }}>
        <AnimatePresence onExitComplete={finishClose}>
          {active && (
            <m.article className="case-sheet" key={active.href}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: 12 }} transition={{ duration: reduced ? 0.01 : 0.26, ease }}>
              <button className="case-close" type="button" aria-label="Close case study" onClick={close}>×</button>
              <div ref={destination} className="case-cover case-destination" data-tone={active.tone}>
                {active.project.image ? <img src={active.project.image} alt="" /> : <span className="case-letter" aria-hidden="true">{Array.from(active.project.title)[0]}</span>}
              </div>
              <m.div className="case-sheet-copy" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0.01 : 0.46, delay: reduced ? 0 : 0.14, ease }}>
                <p className="garden-label">{active.project.type || 'Project'}</p>
                <h2>{active.project.title}</h2>
                {active.project.description && <p>{active.project.description}</p>}
                {(active.project.approach || active.project.takeaways) && (
                  <div className="case-notes">
                    {active.project.approach && <section><h3>Approach</h3><p>{active.project.approach}</p></section>}
                    {active.project.takeaways && <section><h3>Takeaways</h3><p>{active.project.takeaways}</p></section>}
                  </div>
                )}
                <div className="garden-actions">
                  {active.project.url && <a className="garden-button garden-primary" href={active.project.url}>Visit project ↗</a>}
                  <a className="case-open" href={active.href}>Open standalone case study ↗</a>
                </div>
              </m.div>
            </m.article>
          )}
        </AnimatePresence>
      </dialog>
      </LazyMotion>
    </MotionConfig>
  );
}

let root;
let sequence = 0;
export function openCase(host, link) {
  root ??= createRoot(host);
  const cover = link.querySelector('.case-cover');
  const selection = {
    project: JSON.parse(link.dataset.case),
    rect: cover.getBoundingClientRect(),
    tone: cover.dataset.tone,
    href: link.href,
  };
  root.render(<CaseStudies key={++sequence} selection={selection} opener={link} />);
}
