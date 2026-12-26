import OrganizationSettings from "./organization/OrganizationSettings";
import ProductManagement from "./products/ProductManagement";

import { useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  ChevronRight,
  CreditCard,
  FileText,
  LayoutGrid,
  MonitorCog,
  Package,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
  Warehouse,
} from "lucide-react";

const adminSections = [
  {
    id: "dashboard",
    label: "Dashboard",
    description: "Business overview and administrative alerts",
    icon: BarChart3,
  },
  {
    id: "organization",
    label: "Organization",
    description: "Companies, stores, registers and regional settings",
    icon: Building2,
  },
  {
    id: "pos-layouts",
    label: "POS Layouts",
    description: "Popular products, categories and tile arrangement",
    icon: LayoutGrid,
  },
  {
    id: "products",
    label: "Products",
    description: "Product catalogue, pricing and POS behaviour",
    icon: Package,
  },
  {
    id: "users-security",
    label: "Users & Security",
    description: "Users, roles, permissions and approval policies",
    icon: Users,
  },
  {
    id: "payments",
    label: "Payments",
    description: "Tender types, processors, terminals and surcharges",
    icon: CreditCard,
  },
  {
    id: "devices",
    label: "Devices & Connections",
    description: "Printers, scanners, drawers, displays and scales",
    icon: MonitorCog,
  },
  {
    id: "tax-compliance",
    label: "Tax & Compliance",
    description: "Countries, jurisdictions, taxes, deposits and levies",
    icon: ShieldCheck,
  },
  {
    id: "reports",
    label: "Reports",
    description: "Sales, payments, taxes, registers and audit reports",
    icon: FileText,
  },
  {
    id: "receipt-settings",
    label: "Receipts & Documents",
    description: "Receipt layouts, legal fields and print profiles",
    icon: ReceiptText,
  },
  {
    id: "inventory",
    label: "Inventory",
    description: "Stock, receiving and adjustments",
    icon: Warehouse,
    comingLater: true,
  },
  {
    id: "system-settings",
    label: "System Settings",
    description: "Languages, currencies, time zones and integrations",
    icon: Settings,
  },
];

export default function AdminPage({ onBack }) {
  const [activeSection, setActiveSection] = useState("dashboard");

  const selectedSection =
    adminSections.find((section) => section.id === activeSection) ||
    adminSections[0];

  const SelectedIcon = selectedSection.icon;

  return (
    <div className="flex h-screen overflow-hidden bg-[#071525] text-white">
      {/* ADMIN SIDEBAR */}
      <aside className="flex w-[310px] flex-col border-r border-slate-800 bg-[#091827]">
        <div className="border-b border-slate-800 p-5">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-blue-600">
              <Settings size={24} />
            </div>

            <div>
              <div className="text-xl font-bold">NexaPOS Admin</div>

              <div className="text-xs text-slate-400">
                Administration & Configuration
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {adminSections.map((section) => {
            const Icon = section.icon;
            const isActive = activeSection === section.id;

            return (
              <button
                key={section.id}
                type="button"
                onClick={() => setActiveSection(section.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition ${
                  isActive
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:bg-[#132943]"
                }`}
              >
                <Icon size={20} />

                <span className="flex-1 font-semibold">{section.label}</span>

                {section.comingLater ? (
                  <span className="rounded-full bg-slate-700 px-2 py-1 text-[10px] font-bold text-slate-300">
                    LATER
                  </span>
                ) : (
                  <ChevronRight
                    size={16}
                    className={isActive ? "text-white" : "text-slate-600"}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4">
          <button
            type="button"
            onClick={onBack}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#10233a] py-3 font-bold hover:border-blue-500"
          >
            <ArrowLeft size={19} />
            Return to Register Control
          </button>
        </div>
      </aside>

      {/* ADMIN CONTENT */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-[76px] items-center border-b border-slate-800 bg-[#0a1a2d] px-7">
          <div>
            <div className="text-sm font-semibold uppercase tracking-wide text-blue-400">
              Administration
            </div>

            <h1 className="text-2xl font-bold">{selectedSection.label}</h1>
          </div>

          <div className="flex-1" />

          <div className="text-right">
            <div className="font-semibold">Administrator</div>

            <div className="text-xs text-slate-400">
              Royal Foodland · Register 1
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-7">
          <section className="rounded-3xl border border-slate-800 bg-[#0c1c30] p-8">
            <div className="flex items-start gap-5">
              <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-blue-800 bg-blue-950/40 text-blue-300">
                <SelectedIcon size={32} />
              </div>

              <div>
                <h2 className="text-3xl font-bold">{selectedSection.label}</h2>

                <p className="mt-2 text-slate-400">
                  {selectedSection.description}
                </p>
              </div>
            </div>

            {activeSection === "organization" ? (
              <div className="mt-8">
                <OrganizationSettings />
              </div>
            ) : activeSection === "products" ? (
              <div className="mt-8">
                <ProductManagement />
              </div>
            ) : selectedSection.comingLater ? (
              <div className="mt-8 rounded-2xl border border-amber-800 bg-amber-950/20 p-6">
                <div className="font-bold text-amber-300">
                  Planned for a later phase
                </div>

                <p className="mt-2 text-sm text-slate-400">
                  Inventory will be implemented after the Admin, international
                  settings, permissions, devices and reporting foundations are
                  complete.
                </p>
              </div>
            ) : (
              <div className="mt-8 rounded-2xl border border-slate-700 bg-[#091827] p-8 text-center">
                <div className="text-lg font-bold">
                  {selectedSection.label} module is ready to be configured
                </div>

                <p className="mx-auto mt-2 max-w-xl text-sm text-slate-400">
                  This Admin shell is now in place. We will build and connect
                  this module without disturbing the working POS.
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
