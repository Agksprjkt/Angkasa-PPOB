export interface ListenerOrderAccount {
  id: string;
  name: string;
  bank: string;
  accountNumberMasked: string;
}

export interface ListenerOrderOptions {
  available: boolean;
  qrisAvailable: boolean;
  accounts: ListenerOrderAccount[];
  allowGuestOrders: boolean;
}

export const unavailableListenerOrderOptions: ListenerOrderOptions = {
  available: false,
  qrisAvailable: false,
  accounts: [],
  allowGuestOrders: false,
};

// Single source of truth for what the checkout may offer: the gateway must be
// active, LISTENER configured, and at least one automatic method present.
export function buildListenerOrderOptions(input: {
  gatewayActive: boolean;
  config: { enabled: boolean; origin: string; apiKey: string; qrisId: string; allowGuestOrders: boolean } | null;
  accounts: ListenerOrderAccount[];
}): ListenerOrderOptions {
  const { gatewayActive, config } = input;
  if (!gatewayActive || !config || !config.enabled || !config.origin || !config.apiKey) {
    return unavailableListenerOrderOptions;
  }
  const qrisAvailable = /^\d{4}$/.test(config.qrisId);
  return {
    available: qrisAvailable || input.accounts.length > 0,
    qrisAvailable,
    accounts: input.accounts,
    allowGuestOrders: config.allowGuestOrders,
  };
}
