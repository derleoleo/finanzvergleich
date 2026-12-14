import { useState } from "react";
import { Link, useLocation, Outlet } from "react-router-dom";
import { createPageUrl } from "@/utils";
import BrandLogo from "@/components/BrandLogo";
import Weiterempfehlung from "@/components/Weiterempfehlung";
import { useAuth } from "@/contexts/AuthContext";
import { useSubscription } from "@/contexts/SubscriptionContext";
import { supabase } from "@/lib/supabase";

import {
  Calculator,
  TrendingUp,
  BarChart3,
  SlidersHorizontal,
  Home,
  Target,
  TrendingDown,
  Wallet,
  MessageSquare,
  Send,
  X,
  User,
  LogOut,
  Lock,
  PiggyBank,
  CircleHelp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";

type NavItem = {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Zusätzliche Pfade, bei denen der Eintrag als aktiv markiert wird */
  activeUrls?: string[];
  /**
   * Seite außerhalb der Anwendung (statisch gebaut, kein Router-Pfad).
   * Solche Ziele brauchen ein echtes `<a href>`: Ein `<Link to>` bliebe im
   * React-Router hängen, der die Adresse nicht kennt, und landete im 404.
   */
  extern?: boolean;
};

const calculatorItems: NavItem[] = [
  { title: "Übersicht", url: createPageUrl("Home"), icon: Home },
  {
    title: "Depot vs. LV",
    url: createPageUrl("Calculator"),
    icon: Calculator,
    // Auf der Seite wird zwischen monatlicher und einmaliger Anlage umgeschaltet
    activeUrls: [createPageUrl("Calculator"), createPageUrl("SinglePaymentCalculator")],
  },
  {
    title: "BestAdvice",
    url: createPageUrl("BestAdviceCalculator"),
    icon: Target,
  },
  {
    title: "Rentenlücke",
    url: createPageUrl("PensionGapCalculator"),
    icon: TrendingDown,
  },
  {
    title: "Altersvorsorgedepot",
    url: createPageUrl("AvdCalculator"),
    icon: PiggyBank,
  },
  { title: "Entnahmeplan", url: createPageUrl("WithdrawalPlan"), icon: Wallet },
];

const resultItems = [
  { title: "Alle Ergebnisse", url: createPageUrl("Results"), icon: BarChart3 },
];

const profileItems: NavItem[] = [
  { title: "Mein Profil", url: createPageUrl("Profile"), icon: User },
  { title: "Voreinstellungen", url: createPageUrl("Defaults"), icon: SlidersHorizontal },
  {
    title: "Was die Rechner können",
    url: "/was-die-rechner-koennen",
    icon: CircleHelp,
    extern: true,
  },
  { title: "Premium", url: createPageUrl("Pricing"), icon: TrendingUp },
];

type Props = {
  children?: React.ReactNode;
};

const PAID_ONLY_URLS = [
  createPageUrl("AvdCalculator"),
  createPageUrl("BestAdviceCalculator"),
  createPageUrl("PensionGapCalculator"),
  createPageUrl("WithdrawalPlan"),
  createPageUrl("Defaults"),
];

export default function Layout({ children }: Props) {
  const location = useLocation();
  const { user, signOut } = useAuth();
  const { isPaid } = useSubscription();

  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackType, setFeedbackType] = useState("verbesserung");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackEmail, setFeedbackEmail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  // Text statt Schalter: Die Drosselung nennt eine Grenze, und die gehoert
  // dem Nutzer gesagt - sonst steht da „Fehler“ und er versucht es sofort
  // wieder.
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const handleSendFeedback = async () => {
    if (!feedbackMessage.trim()) return;
    setIsSending(true);
    setFeedbackError(null);

    try {
      // Eigene Funktion statt Formspree: kein weiterer Auftragsverarbeiter,
      // keine Übermittlung in die USA.
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Keine Sitzung");

      const res = await fetch("/api/send-feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          typ: feedbackType,
          nachricht: feedbackMessage,
          email: feedbackEmail,
        }),
      });

      if (!res.ok) {
        const grund = await res
          .json()
          .then((d: { error?: string }) => d?.error)
          .catch(() => undefined);
        throw new Error(grund || "Feedback fehlgeschlagen");
      }

      setFeedbackMessage("");
      setFeedbackEmail("");
      setFeedbackType("verbesserung");
      setFeedbackSent(true);

      setTimeout(() => {
        setFeedbackSent(false);
        setShowFeedback(false);
      }, 2000);
    } catch (e) {
      setFeedbackError(
        e instanceof Error && e.message
          ? e.message
          : "Fehler beim Senden. Bitte später erneut versuchen."
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <SidebarProvider>
      {/* WICHTIG: h-screen + overflow-hidden -> NUR rechter Content scrollt */}
      <div className="h-screen w-full bg-slate-50 overflow-hidden flex">
        {/* Sidebar: sticky + volle Höhe, eigener Scroll */}
        <Sidebar className="border-r border-slate-200 bg-white h-screen flex flex-col overflow-hidden print:hidden">
          <SidebarHeader className="border-b border-slate-100 p-6">
            <Link
              to={createPageUrl("Home")}
              className="hover:opacity-80 transition-opacity block"
            >
              <BrandLogo markClassName="h-9 w-9" textClassName="text-xl text-slate-900" />
            </Link>
          </SidebarHeader>

          {/* SidebarContent: scrollt, wenn nötig */}
          <SidebarContent className="p-3 overflow-y-auto flex-1">
            <SidebarGroup>
              <SidebarGroupLabel className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">
                Rechner
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {calculatorItems.map((item) => (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton
                        asChild
                        className={`hover:bg-slate-50 hover:text-slate-900 transition-all duration-200 rounded-xl mb-1 ${
                          (item.activeUrls ?? [item.url]).includes(location.pathname)
                            ? "bg-slate-100 text-slate-900 font-medium"
                            : "text-slate-600"
                        }`}
                      >
                        <Link
                          to={item.url}
                          className="flex items-center gap-3 px-4 py-3"
                        >
                          <item.icon className="w-5 h-5" />
                          <span className="font-medium text-sm flex-1">
                            {item.title}
                          </span>
                          {/*
                            Das Schloss sagte bisher nur „hier geht es nicht
                            weiter" – und genau das stimmt nicht mehr: Dahinter
                            wartet eine Beispielrechnung. Ohne den Zusatz
                            klickt niemand, der sie sehen sollte. (Gezeigt wird
                            es nur an Rechnern; die Voreinstellungen stehen in
                            einer anderen Gruppe und haben keine Vorschau.)
                          */}
                          {!isPaid && PAID_ONLY_URLS.includes(item.url) && (
                            <span
                              className="shrink-0 flex items-center"
                              title="Premium – ohne Abo als Beispielrechnung zu sehen"
                            >
                              <Lock className="w-3 h-3 text-slate-400" />
                              <span className="sr-only">
                                Premium, als Beispielrechnung zu sehen
                              </span>
                            </span>
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup>
              <SidebarGroupLabel className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">
                Ergebnisse
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {resultItems.map((item) => (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton
                        asChild
                        className={`hover:bg-slate-50 hover:text-slate-900 transition-all duration-200 rounded-xl mb-1 ${
                          location.pathname === item.url
                            ? "bg-slate-100 text-slate-900 font-medium"
                            : "text-slate-600"
                        }`}
                      >
                        <Link
                          to={item.url}
                          className="flex items-center gap-3 px-4 py-3"
                        >
                          <item.icon className="w-5 h-5" />
                          <span className="font-medium text-sm">
                            {item.title}
                          </span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            <SidebarGroup>
              <SidebarGroupLabel className="text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 py-3">
                Einstellungen
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {profileItems.map((item) => {
                    const inhalt = (
                      <>
                        <item.icon className="w-5 h-5" />
                        <span className="font-medium text-sm">
                          {item.title}
                        </span>
                      </>
                    );
                    const zeile = "flex items-center gap-3 px-4 py-3";
                    return (
                      <SidebarMenuItem key={item.title}>
                        <SidebarMenuButton
                          asChild
                          className={`hover:bg-slate-50 hover:text-slate-900 transition-all duration-200 rounded-xl mb-1 ${
                            location.pathname === item.url
                              ? "bg-slate-100 text-slate-900 font-medium"
                              : "text-slate-600"
                          }`}
                        >
                          {item.extern ? (
                            <a href={item.url} className={zeile}>
                              {inhalt}
                            </a>
                          ) : (
                            <Link to={item.url} className={zeile}>
                              {inhalt}
                            </Link>
                          )}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>

          <SidebarFooter className="border-t border-gray-200 p-4 space-y-3 shrink-0 overflow-y-auto max-h-[60vh]">
            {/* Nutzer-Info + Abmelden */}
            <div className="flex items-center gap-2 px-1">
              <span className="flex-1 text-xs text-slate-500 truncate min-w-0">{user?.email}</span>
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0 text-slate-500 hover:text-slate-900 px-2"
                onClick={() => signOut()}
                title="Abmelden"
              >
                <LogOut className="w-4 h-4" />
              </Button>
            </div>
            {showFeedback ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-sm text-slate-900">
                    Feedback
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowFeedback(false)}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>

                <Select value={feedbackType} onValueChange={setFeedbackType}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="verbesserung">Verbesserung</SelectItem>
                    <SelectItem value="wunschrechner">Wunschrechner</SelectItem>
                    <SelectItem value="fehler">Fehler</SelectItem>
                    <SelectItem value="sonstiges">Sonstiges</SelectItem>
                  </SelectContent>
                </Select>

                <Textarea
                  placeholder="Ihre Nachricht..."
                  value={feedbackMessage}
                  onChange={(e) => setFeedbackMessage(e.target.value)}
                  rows={3}
                  className="text-xs"
                />

                <Input
                  type="email"
                  placeholder="Ihre E-Mail-Adresse"
                  value={feedbackEmail}
                  onChange={(e) => setFeedbackEmail(e.target.value)}
                  className="h-8 text-xs"
                />

                {feedbackError && (
                  <p className="text-xs text-red-500">{feedbackError}</p>
                )}

                <Button
                  size="sm"
                  className="w-full bg-slate-800 hover:bg-slate-700"
                  onClick={handleSendFeedback}
                  disabled={isSending || !feedbackMessage.trim() || !feedbackEmail.trim()}
                >
                  {isSending ? (
                    <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                  ) : feedbackSent ? (
                    "✓ Gesendet!"
                  ) : (
                    <>
                      <Send className="w-3 h-3 mr-2" />
                      Absenden
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Button
                  variant="outline"
                  className="w-full justify-start text-slate-600 hover:text-slate-900"
                  onClick={() => setShowFeedback(true)}
                >
                  <MessageSquare className="w-4 h-4 mr-2" />
                  Feedback & Wünsche
                </Button>
                <Weiterempfehlung />
              </div>
            )}

            <div className="flex justify-center gap-3 pt-1">
              <Link to="/impressum" className="text-[11px] text-slate-400 hover:text-slate-600 transition-colors">Impressum</Link>
              <span className="text-slate-300 text-[11px]">·</span>
              <Link to="/datenschutz" className="text-[11px] text-slate-400 hover:text-slate-600 transition-colors">Datenschutz</Link>
              <span className="text-slate-300 text-[11px]">·</span>
              <Link to="/agb" className="text-[11px] text-slate-400 hover:text-slate-600 transition-colors">AGB</Link>
            </div>
          </SidebarFooter>
        </Sidebar>

        {/* Rechter Bereich: ebenfalls volle Höhe + nur hier scrollen */}
        <main className="flex-1 h-screen overflow-hidden flex flex-col">
          {/* Mobile Header bleibt optional – aber Content scrollt darunter */}
          <header className="bg-white border-b border-slate-200 px-4 py-3 md:hidden shrink-0 print:hidden">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="hover:bg-gray-100 p-2 rounded-lg transition-colors duration-200 shrink-0" />
              <BrandLogo markClassName="h-7 w-7" textClassName="text-lg text-slate-900" />
            </div>
          </header>

          {/* Hier wird gescrollt */}
          <div className="flex-1 overflow-y-auto print:overflow-visible">
            <style>{`
              :root {
                --color-primary: #1e293b;
                --color-primary-light: #334155;
                --color-accent: #3b82f6;
                --color-accent-light: #60a5fa;
                --color-success: #059669;
                --color-warning: #d97706;
                --color-error: #dc2626;
                --color-surface: #ffffff;
                --color-background: #f8fafc;
                --color-border: #e2e8f0;
                --color-text: #0f172a;
                --color-text-muted: #64748b;
              }
            `}</style>

            {children ?? <Outlet />}

            {/* Mobile-Footer mit rechtlichen Links */}
            <footer className="md:hidden border-t border-slate-100 py-4 px-4 flex justify-center gap-4 bg-white print:hidden">
              <Link to="/impressum" className="text-xs text-slate-400 hover:text-slate-600">Impressum</Link>
              <span className="text-slate-300 text-xs">·</span>
              <Link to="/datenschutz" className="text-xs text-slate-400 hover:text-slate-600">Datenschutz</Link>
              <span className="text-slate-300 text-xs">·</span>
              <Link to="/agb" className="text-xs text-slate-400 hover:text-slate-600">AGB</Link>
            </footer>
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
}
