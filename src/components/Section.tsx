import type { ReactNode } from "react";

type SectionProps = {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
};

export const Section = ({ title, children, actions }: SectionProps) => (
  <section className="section" aria-labelledby={`${title}-heading`}>
    <div className="sectionHeader">
      <h2 id={`${title}-heading`}>{title}</h2>
      {actions ? <div className="sectionActions">{actions}</div> : null}
    </div>
    {children}
  </section>
);
