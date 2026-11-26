'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function SidebarLink({ href, className = '', children }: { href: string; className?: string; children: React.ReactNode }) {
  const active = usePathname() === href;
  return (
    <Link href={href} className={`side-link ${className} ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
      {children}
    </Link>
  );
}
