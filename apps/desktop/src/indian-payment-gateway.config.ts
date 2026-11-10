/**
 * Aethroxis Indian Payment Gateway Configuration & Document Integration
 *
 * This file is the central place to connect your Indian payment gateway and UPI credentials.
 * When you receive your merchant documents and API keys from your payment provider,
 * enter them below to receive live payments directly in your Indian bank account.
 */

export interface IndianPaymentConfig {
  /** Mode: 'test' for simulation and testing; 'live' for real customer payments */
  mode: 'test' | 'live'

  /**
   * Direct UPI Gateway (Google Pay, PhonePe, Paytm, BHIM, Cred)
   * Generates dynamic UPI QR codes with exact amounts in INR.
   * Funds are credited directly to your bank VPA without third-party fees.
   */
  upi: {
    enabled: boolean
    /** Your business or personal UPI ID / VPA (e.g. 'aethroxis.ai@okhdfcbank' or 'yourname@paytm') */
    vpa: string
    /** Merchant or Business display name shown inside payment apps */
    merchantName: string
    /** Merchant Category Code (5734 = Computer Software / AI Services) */
    mcc: string
  }

  /**
   * Razorpay Payment Gateway (Optional - for Card, Net Banking & Auto-capture)
   * Obtain from https://dashboard.razorpay.com after submitting Business KYC documents:
   * - Business PAN, GSTIN, Bank Account Cancelled Cheque, Business Proof
   */
  razorpay: {
    enabled: boolean
    keyId: string
    keySecret: string
    webhookSecret?: string
  }

  /**
   * Cashfree Payment Gateway (Optional)
   * Obtain from https://merchant.cashfree.com
   */
  cashfree: {
    enabled: boolean
    appId: string
    secretKey: string
  }

  /**
   * PhonePe Payment Gateway (Optional)
   * Obtain from https://business.phonepe.com
   */
  phonepe: {
    enabled: boolean
    merchantId: string
    saltKey: string
    saltIndex: string
  }
}

/**
 * Active configuration used by Aethroxis desktop and web client.
 * You can edit this object anytime to update your UPI ID or payment gateway keys.
 */
export const INDIAN_PAYMENT_CONFIG: IndianPaymentConfig = {
  mode: 'test',
  upi: {
    enabled: true,
    vpa: 'aethroxis.ai@upi',
    merchantName: 'Aethroxis AI',
    mcc: '5734',
  },
  razorpay: {
    enabled: false,
    keyId: '',
    keySecret: '',
  },
  cashfree: {
    enabled: false,
    appId: '',
    secretKey: '',
  },
  phonepe: {
    enabled: false,
    merchantId: '',
    saltKey: '',
    saltIndex: '1',
  },
}
