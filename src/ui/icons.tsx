const Icon = ({ children }: { children: React.ReactNode }) => (
  <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const Picture = () => <Icon><rect x="3" y="4" width="18" height="16" rx="4" /><circle cx="8.8" cy="9.8" r="1.7" /><path d="m4 17.5 4.6-3.7 3.2 2.5 4-4L21 17" /></Icon>;
export const Scan = () => <Icon><path d="M4 8.5V7a3 3 0 0 1 3-3h1.5M15.5 4H17a3 3 0 0 1 3 3v1.500M20 15.500V17a3 3 0 0 1-3 3h-1.500M8.5 20H7a3 3 0 0 1-3-3v-1.500M4 12h16" /></Icon>;
export const Paste = () => <Icon><path d="M9 5H7a2.5 2.5 0 0 0-2.5 2.500v11A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.500v-11A2.5 2.5 0 0 0 17 5h-2" /><rect x="9" y="3" width="6" height="4" rx="1.3" /></Icon>;
export const Close = () => <Icon><path d="m6.5 6.5 11 11M17.5 6.500l-11 11" /></Icon>;
export const Copy = () => <Icon><rect x="8.5" y="8.5" width="12" height="12" rx="3" /><path d="M15.5 5.500a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2" /></Icon>;
export const Out = () => <Icon><path d="M8 16 17 7M9.5 7H17v7.5" /></Icon>;
export const Again = () => <Icon><path d="M20 12a8 8 0 1 1-2.6-5.900M20 3.500v4.500h-4.5" /></Icon>;
export const Tick = () => <Icon><path d="m5 12.8 4.6 4.700L19 7.5" /></Icon>;
export const Doubt = () => <Icon><path d="M12 6v7.500M12 18v.01" /></Icon>;
