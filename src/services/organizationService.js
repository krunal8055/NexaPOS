export const defaultOrganizationSettings = {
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

const STORAGE_KEY = "nexapos-organization-settings";

export function getOrganizationSettings() {
  const savedSettings = localStorage.getItem(STORAGE_KEY);

  if (!savedSettings) {
    return defaultOrganizationSettings;
  }

  try {
    const parsedSettings = JSON.parse(savedSettings);

    return {
      ...defaultOrganizationSettings,
      ...parsedSettings,

      organization: {
        ...defaultOrganizationSettings.organization,
        ...parsedSettings.organization,
      },

      store: {
        ...defaultOrganizationSettings.store,
        ...parsedSettings.store,
      },

      registers:
        Array.isArray(parsedSettings.registers) &&
        parsedSettings.registers.length > 0
          ? parsedSettings.registers
          : defaultOrganizationSettings.registers,
    };
  } catch {
    return defaultOrganizationSettings;
  }
}

export function saveOrganizationSettings(settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));

  return settings;
}

export function getActiveRegister(settings) {
  const activeRegister = settings.registers.find((register) => register.active);

  return (
    activeRegister ||
    settings.registers[0] ||
    defaultOrganizationSettings.registers[0]
  );
}
