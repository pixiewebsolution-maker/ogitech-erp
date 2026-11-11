/** Authored line-art of an industrial plant (storage tanks, columns, pipe rack, flare) for the welcome band. Decorative. */
export function Skyline({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 190" className={className} role="presentation" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
      <path d="M0 176H520" strokeWidth="2" />
      {/* storage tank with floating roof and stairs */}
      <path d="M24 176V112q0-10 10-10h120q10 0 10 10v64" />
      <path d="M24 112q70-16 140 0" />
      <path d="M44 176V122M70 176V118M96 176V116M122 176V118M148 176V122" opacity=".45" />
      <path d="M164 112l-20 30 20 12-20 22" opacity=".7" />
      {/* second smaller tank */}
      <path d="M186 176v-44q0-8 8-8h72q8 0 8 8v44" />
      <path d="M186 132q44-12 88 0" />
      {/* distillation columns */}
      <path d="M312 176V54q0-8 8-8h12q8 0 8 8v122" />
      <path d="M312 78h28M312 108h28M312 138h28" opacity=".55" />
      <path d="M326 46V34" />
      <path d="M362 176V82q0-7 7-7h10q7 0 7 7v94" />
      <path d="M362 108h24M362 136h24" opacity=".55" />
      {/* reactor / vessel with legs */}
      <path d="M410 176v-24M446 176v-24" />
      <path d="M404 152V110a24 24 0 0 1 48 0v42z" />
      <path d="M428 86V70" />
      {/* pipe rack */}
      <path d="M340 86H312M386 96H466M452 114h30V176M482 150h26" />
      <path d="M470 176V132M490 176V132M510 176V132M470 132h40" opacity=".6" />
      {/* flare stack */}
      <path d="M498 132V30" />
      <path d="M498 30q-9-12 0-24 9 12 0 24z" />
    </svg>
  );
}
