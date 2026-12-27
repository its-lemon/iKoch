import { useEffect, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Gauge,
  Github,
  Globe,
  Home,
  Minus,
  MonitorPlay,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { COPY, type Lang } from "./i18n";
import { SimulatorApp } from "./simulator/SimulatorApp";

const RELEASES_URL = "https://github.com/its-lemon/iKoch/releases/latest";
const GITHUB_LATEST_API = "https://api.github.com/repos/its-lemon/iKoch/releases/latest";
const REPO_URL = "https://github.com/its-lemon/iKoch";
const LINUX_INSTALL_CMD =
  "curl -fsSL https://raw.githubusercontent.com/its-lemon/iKoch/main/install.sh | bash";

type SectionId = "overview" | "demo" | "features" | "install";

const SECTION_IDS: SectionId[] = ["overview", "demo", "features", "install"];

export function App() {
  const [lang, setLang] = useState<Lang>("en");
  const [version, setVersion] = useState<string>(__IKOCH_VERSION__);
  const [downloadUrl, setDownloadUrl] = useState<string>(RELEASES_URL);
  const [linuxAppImageUrl, setLinuxAppImageUrl] = useState<string>(RELEASES_URL);
  const [linuxDebUrl, setLinuxDebUrl] = useState<string>(RELEASES_URL);
  const [copiedCmd, setCopiedCmd] = useState<boolean>(false);
  const [activeSection, setActiveSection] = useState<SectionId>("overview");
  const mainRef = useRef<HTMLElement | null>(null);
  const t = COPY[lang];

  // Follow manual scrolling: highlight the section currently crossing the top
  // of the scroll container. At the bottom the install section may only reach
  // the middle of the viewport on short pages, so allow it there without
  // adding a huge empty tail under the footer.
  useEffect(() => {
    const container = mainRef.current;
    if (!container) return;
    let raf = 0;
    const updateActiveSection = () => {
      raf = 0;
      const containerRect = container.getBoundingClientRect();
      // Reading line about a third down the viewport: highlight the section
      // currently being read, not the one merely peeking into the bottom.
      const threshold =
        containerRect.top + Math.min(240, container.clientHeight * 0.35);
      let current: SectionId = SECTION_IDS[0];
      for (const id of SECTION_IDS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= threshold) {
          current = id;
        }
      }
      const atBottom =
        container.scrollTop + container.clientHeight >=
        container.scrollHeight - 4;
      if (atBottom) {
        const installEl = document.getElementById("install");
        if (
          installEl &&
          installEl.getBoundingClientRect().top <=
            containerRect.top + container.clientHeight * 0.6
        ) {
          current = "install";
        }
      }
      setActiveSection((prev) => (prev === current ? prev : current));
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(updateActiveSection);
    };
    updateActiveSection();
    container.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      container.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch(GITHUB_LATEST_API, {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            tag_name?: string;
            html_url?: string;
            assets?: { name?: string; browser_download_url?: string }[];
          } | null
        ) => {
          if (!active || !data) return;
          const cleanTag = data.tag_name?.trim().replace(/^v/i, "");
          if (cleanTag) setVersion(cleanTag);
          const exeAsset = data.assets?.find((a) =>
            a.name?.toLowerCase().endsWith(".exe")
          );
          const appImageAsset = data.assets?.find((a) =>
            a.name?.toLowerCase().endsWith(".appimage")
          );
          const debAsset = data.assets?.find((a) =>
            a.name?.toLowerCase().endsWith(".deb")
          );
          if (exeAsset?.browser_download_url) {
            setDownloadUrl(exeAsset.browser_download_url);
          } else if (data.html_url) {
            setDownloadUrl(data.html_url);
          }
          if (appImageAsset?.browser_download_url) {
            setLinuxAppImageUrl(appImageAsset.browser_download_url);
          } else if (data.html_url) {
            setLinuxAppImageUrl(data.html_url);
          }
          if (debAsset?.browser_download_url) {
            setLinuxDebUrl(debAsset.browser_download_url);
          } else if (data.html_url) {
            setLinuxDebUrl(data.html_url);
          }
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const navItems: { id: SectionId; label: string; icon: typeof Home }[] = [
    { id: "overview", label: t.navOverview, icon: Home },
    { id: "demo", label: t.navDemo, icon: MonitorPlay },
    { id: "features", label: t.navFeatures, icon: Sparkles },
    { id: "install", label: t.navInstall, icon: Download },
  ];

  const jumpToSection = (id: SectionId) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const renderAdvantageIcon = (icon: string) => {
    const cls = "h-4 w-4 text-[var(--accent)]";
    switch (icon) {
      case "gauge":
        return <Gauge className={cls} />;
      case "cpu":
        return <Cpu className={cls} />;
      case "sliders":
        return <Sliders className={cls} />;
      case "shield":
        return <ShieldCheck className={cls} />;
      default:
        return <Code2 className={cls} />;
    }
  };

  return (
    <div className="flex h-dvh w-full justify-center bg-[var(--bg-app)] p-0 md:p-3">
      <div className="flex h-full w-full max-w-[1600px] flex-col overflow-hidden bg-[var(--bg-app)] shadow-2xl md:rounded-2xl md:border md:border-white/[0.08]">
        {/* App-style Top Status Bar */}
        <header className="flex h-12 shrink-0 select-none items-center justify-between gap-2 border-b border-white/[0.06] bg-[var(--bg-panel)] pl-3.5 pr-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={`${import.meta.env.BASE_URL}32x32.png`}
              alt="iKoch"
              className="h-5 w-5 shrink-0 rounded-md object-contain"
            />
            <span className="text-[13px] font-bold tracking-tight text-[var(--text-primary)]">
              iKoch
            </span>
            <span className="hidden items-center gap-2 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/35 sm:inline-flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              {t.statusBuffering}
            </span>
            <span className="hidden rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-slate-300 md:inline-flex">
              v{version}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setLang((l) => (l === "ru" ? "en" : "ru"))}
              aria-label={lang === "ru" ? "Switch to English" : "Переключить на русский"}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.1]"
            >
              <Globe className="h-3.5 w-3.5" />
              {lang === "ru" ? "RU / EN" : "EN / RU"}
            </button>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              className="hidden h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 transition hover:bg-white/[0.1] sm:inline-flex"
            >
              <Github className="h-3.5 w-3.5" />
            </a>
            <a
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-[11px] font-bold text-white shadow-md transition hover:bg-[var(--accent-hover)]"
            >
              <Download className="h-3.5 w-3.5" />
              {t.downloadShort(version)}
            </a>
            <div
              aria-hidden="true"
              className="ml-1 hidden items-center gap-1 border-l border-white/[0.06] pl-2 lg:flex"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500">
                <Minus className="h-3.5 w-3.5" />
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500">
                <Square className="h-3 w-3" />
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500">
                <X className="h-3.5 w-3.5" />
              </span>
            </div>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          {/* App-style Sidebar */}
          <aside className="hidden w-56 shrink-0 flex-col justify-between border-r border-white/[0.06] bg-[var(--bg-sidebar)] p-3 md:flex">
            <nav className="space-y-1 pt-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      jumpToSection(item.id);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
                      isActive
                        ? "bg-[rgb(var(--accent-rgb)/0.16)] text-[var(--accent-hover)] ring-1 ring-[rgb(var(--accent-rgb)/0.38)]"
                        : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${
                          isActive ? "text-[var(--accent-hover)]" : "text-slate-400"
                        }`}
                      />
                      {item.label}
                    </span>
                  </a>
                );
              })}
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-300 transition hover:bg-white/[0.05] hover:text-white"
              >
                <span className="flex items-center gap-2.5">
                  <Github className="h-4 w-4 text-slate-400" />
                  {t.navGithub}
                </span>
                <ExternalLink className="h-3 w-3 text-slate-500" />
              </a>
            </nav>

            <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.06]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span>{t.sidebarBuffer}</span>
                <span className="font-mono text-slate-400">{t.sidebarBufferValue}</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                <div className="h-full w-full rounded-full bg-emerald-500" />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
                <span>{t.sidebarTray}</span>
                <span className="font-mono text-slate-200">{t.sidebarTrayValue}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>{t.sidebarLicense}</span>
                <span className="font-mono text-slate-200">{t.sidebarLicenseValue}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>{t.sidebarPrivacy}</span>
                <span className="text-emerald-400">{t.sidebarPrivacyValue}</span>
              </div>
            </div>
          </aside>

          {/* Main App View */}
          <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto bg-[var(--bg-app)]">
            <div
              aria-label={t.mobileMenuLabel}
              className="sticky top-0 z-20 flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[var(--bg-panel)] px-3 py-2 md:hidden"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      jumpToSection(item.id);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      isActive
                        ? "bg-[rgb(var(--accent-rgb)/0.16)] text-[var(--accent-hover)] ring-1 ring-[rgb(var(--accent-rgb)/0.38)]"
                        : "bg-white/[0.04] text-slate-300"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </a>
                );
              })}
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300"
              >
                <Github className="h-3.5 w-3.5" />
                GitHub
              </a>
            </div>

            <div className="mx-auto w-full max-w-[1120px] px-4 pb-10 pt-5 sm:px-7 sm:pt-7">
              {/* Overview */}
              <section
                id="overview"
                className="scroll-mt-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[var(--bg-panel)] p-5 sm:p-7"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold text-slate-300">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {t.badge(version)}
                </div>
                <h1 className="mt-4 max-w-3xl text-2xl font-black tracking-tight text-white sm:text-4xl">
                  {t.tagline}
                </h1>
                <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  {t.heroDesc}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-2.5">
                  <a
                    href={downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:bg-[var(--accent-hover)]"
                  >
                    <Download className="h-4 w-4" />
                    {t.downloadBtn(version)}
                  </a>
                  <a
                    href="#install"
                    onClick={(e) => {
                      e.preventDefault();
                      jumpToSection("install");
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/[0.1]"
                  >
                    <Terminal className="h-4 w-4" />
                    {t.downloadLinuxBtn}
                  </a>
                  <a
                    href={REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/[0.1]"
                  >
                    <Github className="h-4 w-4" />
                    {t.githubBtn}
                  </a>
                </div>
                <p className="mt-3 text-xs text-slate-400">{t.trustLine}</p>
              </section>

              {/* Live Simulator */}
              <section id="demo" className="mt-6 scroll-mt-4">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <h2 className="text-lg font-extrabold text-white sm:text-xl">
                    {t.demoTitle}
                  </h2>
                  <p className="text-xs text-slate-400">{t.tryDemoHint}</p>
                </div>
                <div className="relative">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-x-6 -inset-y-4 -z-10 blur-3xl"
                    style={{
                      background:
                        "radial-gradient(ellipse at center, rgb(var(--accent-rgb) / 0.2), transparent 70%)",
                    }}
                  />
                  <SimulatorApp externalLang={lang} />
                </div>
              </section>

              {/* Advantages */}
              <section id="features" className="mt-8 scroll-mt-4">
                <div>
                  <h2 className="text-lg font-extrabold text-white sm:text-xl">
                    {t.advantagesTitle}
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-400">{t.advantagesSub}</p>
                </div>
                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  {t.advantages.map((item) => (
                    <div
                      key={item.title}
                      className="flex flex-col rounded-2xl border border-white/[0.08] bg-[var(--bg-card)] p-4 transition hover:-translate-y-0.5 hover:border-white/20"
                    >
                      <div className="flex items-center justify-between">
                        <div className="text-lg font-black text-[var(--accent)]">
                          {item.metric}
                        </div>
                        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.05] ring-1 ring-white/[0.08]">
                          {renderAdvantageIcon(item.icon)}
                        </div>
                      </div>
                      <div className="mt-3 text-sm font-bold text-white">
                        {item.title}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                        {item.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Installation */}
              <section
                id="install"
                className="mt-8 scroll-mt-4 space-y-6 rounded-2xl border border-white/[0.08] bg-[var(--bg-panel)] p-5 sm:p-7"
              >
                <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
                  <div>
                    <h2 className="text-lg font-extrabold text-white sm:text-xl">
                      {t.installTitle}
                    </h2>
                    <p className="mt-2 max-w-2xl text-sm text-slate-300">
                      {t.installSub}
                    </p>
                  </div>
                  <a
                    href={downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:bg-[var(--accent-hover)]"
                  >
                    <Download className="h-4 w-4" />
                    {t.installBtn(version)}
                  </a>
                </div>

                <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                  <div>
                    <div className="text-sm font-bold text-amber-200">
                      {t.smartScreenTitle}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-amber-100/80">
                      {t.smartScreenDesc}
                    </p>
                  </div>
                </div>

                <div id="install-linux" className="border-t border-white/[0.08] pt-6">
                  <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
                    <div>
                      <h2 className="text-lg font-extrabold text-white sm:text-xl">
                        {t.installLinuxTitle}
                      </h2>
                      <p className="mt-2 max-w-2xl text-sm text-slate-300">
                        {t.installLinuxSub}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <a
                        href={linuxAppImageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white shadow-lg transition hover:bg-[var(--accent-hover)]"
                      >
                        <Download className="h-4 w-4" />
                        {t.installLinuxAppImageBtn}
                      </a>
                      <a
                        href={linuxDebUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/[0.1]"
                      >
                        <Download className="h-4 w-4" />
                        {t.installLinuxDebBtn}
                      </a>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="mb-2 text-xs font-medium text-slate-400">
                      {t.installLinuxTerminalLabel}
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/40 px-4 py-3 font-mono text-xs text-slate-200">
                      <code className="overflow-x-auto whitespace-nowrap">
                        {LINUX_INSTALL_CMD}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard
                            ?.writeText(LINUX_INSTALL_CMD)
                            .catch(() => {});
                          setCopiedCmd(true);
                          setTimeout(() => setCopiedCmd(false), 2000);
                        }}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 font-sans text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.12]"
                      >
                        {copiedCmd ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            {t.copied}
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            {t.copyCmd}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <footer className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-white/[0.07] pt-6 text-xs text-slate-500 sm:flex-row">
                <span>{t.footerNote(version)}</span>
                <div className="flex items-center gap-4">
                  <a
                    href={REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-slate-300"
                  >
                    GitHub
                  </a>
                  <a
                    href={RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-slate-300"
                  >
                    Releases
                  </a>
                </div>
              </footer>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
export default App;
