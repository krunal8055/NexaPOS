import { useState } from "react";
import {
  Building2,
  CheckCircle2,
  Globe2,
  MapPin,
  Monitor,
  Plus,
  Save,
  Store,
  Trash2,
} from "lucide-react";

import {
  getOrganizationSettings,
  saveOrganizationSettings,
} from "../../services/organizationService";

const defaultOrganizationSettings = {
  organization: {
    id: "ORG-001",
    name: "Royal Foodland",
    legalName: "Royal Foodland Inc.",
    businessNumber: "",
    supportEmail: "",
    phone: "",
  },

  store: {
    id: "STORE-001",
    name: "Royal Foodland",
    storeNumber: "001",
    addressLine1: "",
    addressLine2: "",
    city: "",
    regionCode: "ON",
    regionName: "Ontario",
    postalCode: "",
    countryCode: "CA",
    countryName: "Canada",
    currencyCode: "CAD",
    locale: "en-CA",
    timeZone: "America/Toronto",
  },

  registers: [
    {
      id: "REGISTER-001",
      name: "Register 1",
      registerNumber: "1",
      active: true,
      location: "Front Counter",
    },
  ],
};

const countryOptions = [
  {
    code: "CA",
    name: "Canada",
    defaultCurrency: "CAD",
    defaultLocale: "en-CA",
    defaultTimeZone: "America/Toronto",
  },
  {
    code: "US",
    name: "United States",
    defaultCurrency: "USD",
    defaultLocale: "en-US",
    defaultTimeZone: "America/New_York",
  },
  {
    code: "GB",
    name: "United Kingdom",
    defaultCurrency: "GBP",
    defaultLocale: "en-GB",
    defaultTimeZone: "Europe/London",
  },
  {
    code: "AU",
    name: "Australia",
    defaultCurrency: "AUD",
    defaultLocale: "en-AU",
    defaultTimeZone: "Australia/Sydney",
  },
  {
    code: "IN",
    name: "India",
    defaultCurrency: "INR",
    defaultLocale: "en-IN",
    defaultTimeZone: "Asia/Kolkata",
  },
  {
    code: "AE",
    name: "United Arab Emirates",
    defaultCurrency: "AED",
    defaultLocale: "en-AE",
    defaultTimeZone: "Asia/Dubai",
  },
];

const currencyOptions = [
  "CAD",
  "USD",
  "GBP",
  "EUR",
  "AUD",
  "NZD",
  "INR",
  "AED",
  "JPY",
];

const localeOptions = [
  "en-CA",
  "fr-CA",
  "en-US",
  "es-US",
  "en-GB",
  "en-AU",
  "en-IN",
  "en-AE",
  "fr-FR",
  "de-DE",
  "es-ES",
  "ar-AE",
];

const timeZoneOptions = [
  "America/Toronto",
  "America/Halifax",
  "America/St_Johns",
  "America/Vancouver",
  "America/Edmonton",
  "America/Winnipeg",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Paris",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Australia/Sydney",
  "Pacific/Auckland",
];

const inputClassName =
  "w-full rounded-xl border border-slate-700 bg-[#091827] px-4 py-3 text-white outline-none focus:border-blue-500";

const labelClassName = "mb-2 block text-sm font-semibold text-slate-300";

export default function OrganizationSettings() {
  const [settings, setSettings] = useState(getOrganizationSettings);

  const [activeTab, setActiveTab] = useState("business");
  const [saveMessage, setSaveMessage] = useState("");

  const updateOrganization = (field, value) => {
    setSettings((currentSettings) => ({
      ...currentSettings,

      organization: {
        ...currentSettings.organization,
        [field]: value,
      },
    }));

    setSaveMessage("");
  };

  const updateStore = (field, value) => {
    setSettings((currentSettings) => ({
      ...currentSettings,

      store: {
        ...currentSettings.store,
        [field]: value,
      },
    }));

    setSaveMessage("");
  };

  const changeCountry = (countryCode) => {
    const selectedCountry = countryOptions.find(
      (country) => country.code === countryCode,
    );

    if (!selectedCountry) return;

    setSettings((currentSettings) => ({
      ...currentSettings,

      store: {
        ...currentSettings.store,
        countryCode: selectedCountry.code,
        countryName: selectedCountry.name,
        currencyCode: selectedCountry.defaultCurrency,
        locale: selectedCountry.defaultLocale,
        timeZone: selectedCountry.defaultTimeZone,

        /*
          Clear the region because the previous state/province may
          not belong to the newly selected country.
        */
        regionCode: "",
        regionName: "",
      },
    }));

    setSaveMessage("");
  };

  const updateRegister = (registerId, field, value) => {
    setSettings((currentSettings) => ({
      ...currentSettings,

      registers: currentSettings.registers.map((register) =>
        register.id === registerId
          ? {
              ...register,
              [field]: value,
            }
          : register,
      ),
    }));

    setSaveMessage("");
  };

  const addRegister = () => {
    const nextRegisterNumber = settings.registers.length + 1;

    const newRegister = {
      id: `REGISTER-${Date.now()}`,
      name: `Register ${nextRegisterNumber}`,
      registerNumber: String(nextRegisterNumber),
      active: true,
      location: "",
    };

    setSettings((currentSettings) => ({
      ...currentSettings,
      registers: [...currentSettings.registers, newRegister],
    }));

    setSaveMessage("");
  };

  const removeRegister = (registerId) => {
    if (settings.registers.length === 1) {
      setSaveMessage("At least one register must remain configured.");
      return;
    }

    setSettings((currentSettings) => ({
      ...currentSettings,

      registers: currentSettings.registers.filter(
        (register) => register.id !== registerId,
      ),
    }));

    setSaveMessage("");
  };
  const saveSettings = () => {
    /*
      Remove the incorrect "value" properties that may have been
      saved by the earlier update-function bug.
    */
    const { value: ignoredOrganizationValue, ...cleanOrganization } =
      settings.organization;

    const { value: ignoredStoreValue, ...cleanStore } = settings.store;

    const cleanedRegisters = settings.registers.map((register) => {
      const { value: ignoredRegisterValue, ...cleanRegister } = register;

      return {
        ...cleanRegister,
        name: String(cleanRegister.name || "").trim(),
        registerNumber: String(cleanRegister.registerNumber || "").trim(),
        location: String(cleanRegister.location || "").trim(),
      };
    });

    const cleanedSettings = {
      ...settings,

      organization: {
        ...cleanOrganization,
        name: String(cleanOrganization.name || "").trim(),
        legalName: String(cleanOrganization.legalName || "").trim(),
        businessNumber: String(cleanOrganization.businessNumber || "").trim(),
        supportEmail: String(cleanOrganization.supportEmail || "").trim(),
        phone: String(cleanOrganization.phone || "").trim(),
      },

      store: {
        ...cleanStore,
        name: String(cleanStore.name || "").trim(),
        storeNumber: String(cleanStore.storeNumber || "").trim(),
        addressLine1: String(cleanStore.addressLine1 || "").trim(),
        addressLine2: String(cleanStore.addressLine2 || "").trim(),
        city: String(cleanStore.city || "").trim(),
        regionCode: String(cleanStore.regionCode || "")
          .trim()
          .toUpperCase(),
        regionName: String(cleanStore.regionName || "").trim(),
        postalCode: String(cleanStore.postalCode || "")
          .trim()
          .toUpperCase(),
      },

      registers: cleanedRegisters,
    };

    if (!cleanedSettings.organization.name) {
      setSaveMessage("Organization name is required.");
      setActiveTab("business");
      return;
    }

    if (!cleanedSettings.store.name) {
      setSaveMessage("Store name is required.");
      setActiveTab("store");
      return;
    }

    if (cleanedSettings.registers.length === 0) {
      setSaveMessage("At least one register is required.");
      setActiveTab("registers");
      return;
    }

    const invalidRegister = cleanedSettings.registers.find(
      (register) => !register.name || !register.registerNumber,
    );

    if (invalidRegister) {
      setSaveMessage("Every register requires a name and register number.");
      setActiveTab("registers");
      return;
    }

    saveOrganizationSettings(cleanedSettings);

    setSettings(cleanedSettings);
    setSaveMessage("Organization settings saved successfully.");
  };

  const tabs = [
    {
      id: "business",
      label: "Business",
      icon: Building2,
    },
    {
      id: "store",
      label: "Store",
      icon: Store,
    },
    {
      id: "regional",
      label: "Regional",
      icon: Globe2,
    },
    {
      id: "registers",
      label: "Registers",
      icon: Monitor,
    },
  ];

  return (
    <div>
      {/* SUMMARY */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-4">
        <div className="rounded-2xl border border-blue-900 bg-blue-950/20 p-5">
          <div className="text-sm font-semibold uppercase text-blue-400">
            Organization
          </div>

          <div className="mt-2 text-xl font-bold">
            {settings.organization.name || "Not configured"}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-900 bg-emerald-950/20 p-5">
          <div className="text-sm font-semibold uppercase text-emerald-400">
            Store
          </div>

          <div className="mt-2 text-xl font-bold">
            {settings.store.name || "Not configured"}
          </div>
        </div>

        <div className="rounded-2xl border border-purple-900 bg-purple-950/20 p-5">
          <div className="text-sm font-semibold uppercase text-purple-400">
            Region
          </div>

          <div className="mt-2 text-xl font-bold">
            {settings.store.regionName
              ? `${settings.store.regionName}, ${settings.store.countryName}`
              : settings.store.countryName}
          </div>
        </div>

        <div className="rounded-2xl border border-cyan-900 bg-cyan-950/20 p-5">
          <div className="text-sm font-semibold uppercase text-cyan-400">
            Active Registers
          </div>

          <div className="mt-2 text-xl font-bold">
            {settings.registers.filter((register) => register.active).length}
          </div>
        </div>
      </section>

      {/* TABS */}
      <section className="mt-6 overflow-hidden rounded-3xl border border-slate-800 bg-[#0c1c30]">
        <div className="flex flex-wrap gap-2 border-b border-slate-800 bg-[#091827] p-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 rounded-xl px-5 py-3 font-semibold ${
                  isActive
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:bg-[#132943]"
                }`}
              >
                <Icon size={19} />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="p-7">
          {/* BUSINESS */}
          {activeTab === "business" && (
            <div>
              <div className="flex items-start gap-4">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-blue-950/50 text-blue-300">
                  <Building2 size={25} />
                </div>

                <div>
                  <h3 className="text-2xl font-bold">Business Information</h3>

                  <p className="mt-1 text-sm text-slate-400">
                    Configure the organization that owns or operates the stores.
                  </p>
                </div>
              </div>

              <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <label className={labelClassName}>
                    Organization Display Name
                  </label>

                  <input
                    type="text"
                    value={settings.organization.name}
                    onChange={(event) =>
                      updateOrganization("name", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="Business display name"
                  />
                </div>

                <div>
                  <label className={labelClassName}>Legal Business Name</label>

                  <input
                    type="text"
                    value={settings.organization.legalName}
                    onChange={(event) =>
                      updateOrganization("legalName", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="Registered legal name"
                  />
                </div>

                <div>
                  <label className={labelClassName}>
                    Business or Tax Registration Number
                  </label>

                  <input
                    type="text"
                    value={settings.organization.businessNumber}
                    onChange={(event) =>
                      updateOrganization("businessNumber", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="Optional"
                  />
                </div>

                <div>
                  <label className={labelClassName}>Business Phone</label>

                  <input
                    type="tel"
                    value={settings.organization.phone}
                    onChange={(event) =>
                      updateOrganization("phone", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="+1 555 555 5555"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className={labelClassName}>Support Email</label>

                  <input
                    type="email"
                    value={settings.organization.supportEmail}
                    onChange={(event) =>
                      updateOrganization("supportEmail", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="support@example.com"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STORE */}
          {activeTab === "store" && (
            <div>
              <div className="flex items-start gap-4">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-emerald-950/50 text-emerald-300">
                  <Store size={25} />
                </div>

                <div>
                  <h3 className="text-2xl font-bold">Store Information</h3>

                  <p className="mt-1 text-sm text-slate-400">
                    Configure the physical store currently connected to this
                    NexaPOS installation.
                  </p>
                </div>
              </div>

              <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <label className={labelClassName}>Store Name</label>

                  <input
                    type="text"
                    value={settings.store.name}
                    onChange={(event) =>
                      updateStore("name", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="Store display name"
                  />
                </div>

                <div>
                  <label className={labelClassName}>Store Number</label>

                  <input
                    type="text"
                    value={settings.store.storeNumber}
                    onChange={(event) =>
                      updateStore("storeNumber", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="001"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className={labelClassName}>Address Line 1</label>

                  <input
                    type="text"
                    value={settings.store.addressLine1}
                    onChange={(event) =>
                      updateStore("addressLine1", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="Street address"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className={labelClassName}>Address Line 2</label>

                  <input
                    type="text"
                    value={settings.store.addressLine2}
                    onChange={(event) =>
                      updateStore("addressLine2", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="Unit, suite or building"
                  />
                </div>

                <div>
                  <label className={labelClassName}>City</label>

                  <input
                    type="text"
                    value={settings.store.city}
                    onChange={(event) =>
                      updateStore("city", event.target.value)
                    }
                    className={inputClassName}
                  />
                </div>

                <div>
                  <label className={labelClassName}>Postal or ZIP Code</label>

                  <input
                    type="text"
                    value={settings.store.postalCode}
                    onChange={(event) =>
                      updateStore("postalCode", event.target.value)
                    }
                    className={inputClassName}
                  />
                </div>
              </div>
            </div>
          )}

          {/* REGIONAL */}
          {activeTab === "regional" && (
            <div>
              <div className="flex items-start gap-4">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-purple-950/50 text-purple-300">
                  <Globe2 size={25} />
                </div>

                <div>
                  <h3 className="text-2xl font-bold">Regional Configuration</h3>

                  <p className="mt-1 text-sm text-slate-400">
                    Define the store jurisdiction, currency, language and time
                    zone. Tax rules will be configured separately.
                  </p>
                </div>
              </div>

              <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <label className={labelClassName}>Country</label>

                  <select
                    value={settings.store.countryCode}
                    onChange={(event) => changeCountry(event.target.value)}
                    className={inputClassName}
                  >
                    {countryOptions.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClassName}>
                    State, Province or Region Name
                  </label>

                  <input
                    type="text"
                    value={settings.store.regionName}
                    onChange={(event) =>
                      updateStore("regionName", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="Ontario"
                  />
                </div>

                <div>
                  <label className={labelClassName}>
                    State, Province or Region Code
                  </label>

                  <input
                    type="text"
                    value={settings.store.regionCode}
                    onChange={(event) =>
                      updateStore("regionCode", event.target.value)
                    }
                    className={inputClassName}
                    placeholder="ON"
                  />
                </div>

                <div>
                  <label className={labelClassName}>Currency</label>

                  <select
                    value={settings.store.currencyCode}
                    onChange={(event) =>
                      updateStore("currencyCode", event.target.value)
                    }
                    className={inputClassName}
                  >
                    {currencyOptions.map((currencyCode) => (
                      <option key={currencyCode} value={currencyCode}>
                        {currencyCode}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClassName}>Language and Locale</label>

                  <select
                    value={settings.store.locale}
                    onChange={(event) =>
                      updateStore("locale", event.target.value)
                    }
                    className={inputClassName}
                  >
                    {localeOptions.map((locale) => (
                      <option key={locale} value={locale}>
                        {locale}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClassName}>Time Zone</label>

                  <select
                    value={settings.store.timeZone}
                    onChange={(event) =>
                      updateStore("timeZone", event.target.value)
                    }
                    className={inputClassName}
                  >
                    {timeZoneOptions.map((timeZone) => (
                      <option key={timeZone} value={timeZone}>
                        {timeZone}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-6 rounded-2xl border border-blue-900 bg-blue-950/20 p-5">
                <div className="flex gap-3">
                  <MapPin className="mt-0.5 shrink-0 text-blue-400" size={22} />

                  <div>
                    <div className="font-bold text-blue-300">
                      Jurisdiction foundation
                    </div>

                    <p className="mt-1 text-sm text-slate-400">
                      Country and region settings identify the store
                      jurisdiction. Tax rates, product tax categories, deposits
                      and levies will be assigned separately under Tax &
                      Compliance.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* REGISTERS */}
          {activeTab === "registers" && (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className="grid h-12 w-12 place-items-center rounded-xl bg-cyan-950/50 text-cyan-300">
                    <Monitor size={25} />
                  </div>

                  <div>
                    <h3 className="text-2xl font-bold">Registers</h3>

                    <p className="mt-1 text-sm text-slate-400">
                      Configure the POS registers assigned to this store.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={addRegister}
                  className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-bold hover:bg-blue-500"
                >
                  <Plus size={20} />
                  Add Register
                </button>
              </div>

              <div className="mt-7 space-y-4">
                {settings.registers.map((register) => (
                  <div
                    key={register.id}
                    className="rounded-2xl border border-slate-700 bg-[#091827] p-5"
                  >
                    <div className="grid grid-cols-1 items-end gap-4 lg:grid-cols-[1fr_180px_1fr_150px_50px]">
                      <div>
                        <label className={labelClassName}>Register Name</label>

                        <input
                          type="text"
                          value={register.name}
                          onChange={(event) =>
                            updateRegister(
                              register.id,
                              "name",
                              event.target.value,
                            )
                          }
                          className={inputClassName}
                        />
                      </div>

                      <div>
                        <label className={labelClassName}>
                          Register Number
                        </label>

                        <input
                          type="text"
                          value={register.registerNumber}
                          onChange={(event) =>
                            updateRegister(
                              register.id,
                              "registerNumber",
                              event.target.value,
                            )
                          }
                          className={inputClassName}
                        />
                      </div>

                      <div>
                        <label className={labelClassName}>Location</label>

                        <input
                          type="text"
                          value={register.location}
                          onChange={(event) =>
                            updateRegister(
                              register.id,
                              "location",
                              event.target.value,
                            )
                          }
                          className={inputClassName}
                          placeholder="Front Counter"
                        />
                      </div>

                      <label className="flex h-[50px] cursor-pointer items-center justify-center gap-3 rounded-xl border border-slate-700 bg-[#132943] px-4">
                        <input
                          type="checkbox"
                          checked={register.active}
                          onChange={(event) =>
                            updateRegister(
                              register.id,
                              "active",
                              event.target.checked,
                            )
                          }
                          className="h-5 w-5"
                        />

                        <span className="font-semibold">
                          {register.active ? "Active" : "Inactive"}
                        </span>
                      </label>

                      <button
                        type="button"
                        onClick={() => removeRegister(register.id)}
                        className="grid h-[50px] w-[50px] place-items-center rounded-xl border border-red-900 bg-red-950/20 text-red-300 hover:bg-red-950/40"
                        aria-label={`Remove ${register.name}`}
                      >
                        <Trash2 size={20} />
                      </button>
                    </div>

                    <div className="mt-3 text-xs text-slate-500">
                      Register ID: {register.id}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* SAVE ACTION */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 bg-[#091827] p-5">
          <div>
            {saveMessage && (
              <div
                className={`flex items-center gap-2 text-sm font-semibold ${
                  saveMessage.includes("successfully")
                    ? "text-emerald-300"
                    : "text-amber-300"
                }`}
              >
                {saveMessage.includes("successfully") && (
                  <CheckCircle2 size={18} />
                )}

                {saveMessage}
              </div>
            )}

            {!saveMessage && (
              <div className="text-sm text-slate-500">
                Changes are not applied until settings are saved.
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={saveSettings}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 font-bold hover:bg-emerald-500"
          >
            <Save size={20} />
            Save Organization Settings
          </button>
        </div>
      </section>
    </div>
  );
}
