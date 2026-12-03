import { Icon } from "@/components/icon";
import Link from "next/link";
import { PwaInstall } from "@/components/pwa-install";

type AppShellProps = {
  active?: "painel" | "producao" | "estoque" | "receitas" | "vendas" | "financeiro" | "relatorios" | "cadastros";
  userEmail?: string;
  contextLabel?: string;
  contextCurrent?: string;
  children: React.ReactNode;
};

const menu = [
  { key: "painel", href: "/", label: "Painel", icon: "dashboard" },
  { key: "producao", href: "/brassagens", label: "Produção", icon: "flask" },
  { key: "estoque", href: "/estoque", label: "Estoque", icon: "box" },
  { key: "receitas", href: "/receitas", label: "Receitas", icon: "document" },
  { key: "vendas", href: "/vendas", label: "Vendas", icon: "cart" },
  { key: "financeiro", href: "/relatorios?aba=custos", label: "Custos", icon: "costs" },
  { key: "relatorios", href: "/relatorios", label: "Relatórios", icon: "chart" },
  { key: "cadastros", href: "/cadastros", label: "Cadastros", icon: "settings" }
] as const;

function iniciais(email?: string) {
  if (!email) return "MC";
  return email.slice(0, 2).toUpperCase();
}

export function AppShell({ active, userEmail, contextLabel = "Minha Cervejaria", contextCurrent = "Mini ERP", children }: AppShellProps) {
  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Link className="brand" href="/">
          <img className="brand-logo" src="/hopflow-logo.png" alt="HopFlow" />
          <span className="brand-subtitle">Mini ERP Cervejeiro</span>
        </Link>

        <nav className="sidebar-nav" aria-label="Navegação principal">
          {menu.map((item) => (
            <Link className={`sidebar-link ${active === item.key ? "active" : ""}`} href={item.href} key={item.key} aria-current={active === item.key ? "page" : undefined}>
              <span className="sidebar-icon" aria-hidden="true"><Icon name={item.icon} /></span>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div className="topbar-context"><span>{contextLabel}</span><span className="topbar-separator">/</span><span className="topbar-muted">{contextCurrent}</span></div>
          <div className="topbar-user"><PwaInstall /><span className="avatar">{iniciais(userEmail)}</span><span className="topbar-user-label"><strong>{userEmail ?? "Cervejeiro"}</strong><small>Cervejaria Caseira</small></span></div>
        </header>
        <div className="app-content">{children}</div>
      </div>
    </div>
  );
}
