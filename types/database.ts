export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type LeadStatus =
  | 'new'                 // Sin Iniciar / Por Calentar
  | 'in_sequence'         // En Calentamiento (Secuencia Activa)
  | 'replied'             // Respondió / Interesado
  | 'assigned_to_sales'   // Derivado a Comercial
  | 'added_to_master'     // En Base Maestra (Brevo)
  | 'unresponsive'        // Sin Respuesta / Finalizado
  | 'bounced'             // Rebotado (Inválido)
  | 'unsubscribed';       // Dado de Baja

export type EmailValidationStatus =
  | 'pending'
  | 'valid_mx'
  | 'invalid_mx'
  | 'role_blocked'
  | 'suppressed';

export type RelevanceTier =
  | 'high'
  | 'medium'
  | 'low'
  | 'competitor'
  | 'unscored';

export type SuppressionReason =
  | 'bounced'
  | 'unsubscribed'
  | 'complained'
  | 'manual_block'
  | 'invalid_mx'
  | 'competitor';

export type CadenceChannel = 'email' | 'linkedin_manual';

export type EnrollmentStatus =
  | 'active'
  | 'paused'
  | 'completed'
  | 'replied'
  | 'bounced';

export type OutreachStatus =
  | 'sent'
  | 'delivered'
  | 'opened'
  | 'clicked'
  | 'bounced'
  | 'failed'
  | 'completed_manual';

export interface LeadSource {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  annual_cost_usd: number;
  use_custom_schedule?: boolean;
  active_days?: number[];
  send_window_start?: string;
  send_window_end?: string;
  is_sending_paused?: boolean;
  created_at: string;
  updated_at: string;
}

export interface ImportBatch {
  id: string;
  source_id: string | null;
  name: string;
  filename: string | null;
  total_rows: number;
  valid_rows: number;
  mx_valid_rows: number;
  mx_invalid_rows: number;
  suppressed_rows: number;
  duplicate_rows: number;
  notes: string | null;
  created_at: string;
  source?: LeadSource;
}

export interface SuppressionEntry {
  id: string;
  email: string;
  reason: SuppressionReason;
  source_note: string | null;
  created_at: string;
}

export interface Company {
  id: string;
  name: string;
  website: string | null;
  country: string | null;
  company_type: string;
  created_at: string;
  updated_at: string;
}

export interface Resource {
  id: string;
  title: string;
  description: string | null;
  resource_url: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface LeadMetadata {
  biography?: string;
  followers?: number;
  phone_extension?: string;
  [key: string]: unknown;
}

export interface Lead {
  id: string;
  company_id: string | null;
  source_id?: string | null;
  import_batch_id?: string | null;
  first_name: string;
  last_name: string | null;
  email: string;
  phone?: string | null;
  instagram_handle?: string | null;
  linkedin_url: string | null;
  preferred_language: 'en' | 'es' | 'pt' | 'de' | 'fr';
  interests: string[];
  status: LeadStatus;
  validation_status?: EmailValidationStatus;
  relevance_tier?: RelevanceTier;
  relevance_reason?: string | null;
  brevo_contact_id?: string | null;
  brevo_synced_at?: string | null;
  unsubscribed_at?: string | null;
  replied_at?: string | null;
  metadata?: LeadMetadata;
  notes: string | null;
  created_at: string;
  updated_at: string;
  company?: Company;
  source?: LeadSource;
  import_batch?: ImportBatch;
  enrollment?: {
    cadence_id: string;
    cadence_name: string;
    current_step_order: number;
    total_steps: number;
    step_channel: CadenceChannel;
    next_run_at: string;
    last_contacted_at: string | null;
  };
}

export interface Cadence {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  steps?: CadenceStep[];
}

export interface CadenceStep {
  id: string;
  cadence_id: string;
  step_order: number;
  delay_days: number;
  channel: CadenceChannel;
  template_subject: string | null;
  template_body: string;
  resource_id: string | null;
  created_at: string;
  updated_at: string;
  resource?: Resource;
}

export interface CadenceEnrollment {
  id: string;
  lead_id: string;
  cadence_id: string;
  current_step_order: number;
  status: EnrollmentStatus;
  next_run_at: string;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
  lead?: Lead;
  cadence?: Cadence;
}

export interface OutreachLog {
  id: string;
  lead_id: string;
  cadence_step_id: string | null;
  channel: CadenceChannel;
  subject: string | null;
  message_body: string;
  resend_email_id: string | null;
  status: OutreachStatus;
  error_message: string | null;
  sent_at: string;
  lead?: Lead;
}

export interface DomainWarmupSettings {
  id: string;
  sender_email: string;
  current_daily_limit: number;
  target_daily_limit: number;
  ramp_up_step: number;
  min_delay_seconds: number;
  max_delay_seconds: number;
  is_paused: boolean;
  created_at: string;
  updated_at: string;
}

// Interfaces auxiliares para Server Actions y UI
export interface ImportBatchResult {
  success: boolean;
  batchId?: string;
  leadIds?: string[];
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  suppressedCount: number;
  mxValidCount: number;
  mxInvalidCount: number;
  createdCompaniesCount: number;
  error?: string;
}

export interface CreateResourceInput {
  title: string;
  description?: string;
  resource_url: string;
  category: string;
}

export interface CreateCadenceStepInput {
  step_order: number;
  delay_days: number;
  channel: CadenceChannel;
  template_subject?: string;
  template_body: string;
  resource_id?: string;
}

export interface CreateCadenceInput {
  name: string;
  description?: string;
  steps: CreateCadenceStepInput[];
}

export interface DashboardStats {
  totalLeads: number;
  newLeads: number;
  inSequence: number;
  replied: number;
  assignedToSales: number;
  addedToMaster: number;
  unresponsive: number;
  bounced: number;
  unsubscribed: number;
  mxValidLeads: number;
  highRelevanceLeads: number;
  totalCompanies: number;
  totalResources: number;
  totalCadences: number;
  quota: {
    canSend: boolean;
    emailsSentToday: number;
    dailyLimit: number;
    remainingToday: number;
  };
}

export interface LeadFormData {
  email: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  instagram_handle?: string;
  company_name?: string;
  company_website?: string;
  company_country?: string;
  linkedin_url?: string;
  preferred_language?: 'en' | 'es' | 'pt' | 'de' | 'fr';
  interests?: string[];
  notes?: string;
  status?: LeadStatus;
  source_id?: string;
  cadence_id?: string;
}

export type UserRole = 'admin' | 'operator' | 'viewer';

export interface UserAccount {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AccessAuditLog {
  id: string;
  user_id: string | null;
  actor_email: string;
  action: string;
  target_email: string | null;
  details: string | null;
  ip_address: string | null;
  created_at: string;
}

export type CommercialStage =
  | 'delivered'
  | 'contacted'
  | 'quoted'
  | 'won'
  | 'lost'
  | 'disqualified';

export type MarketingLeadChannel =
  | 'email_reply'
  | 'whatsapp'
  | 'fair_event'
  | 'linkedin'
  | 'web'
  | 'manual';

export type InvestmentCategory =
  | 'herramienta'
  | 'pauta_ads'
  | 'feria_evento'
  | 'contenido_agencia'
  | 'infraestructura'
  | 'otro';

export interface MarketingLead {
  id: string;
  lead_id: string | null;
  source_id: string | null;
  import_batch_id: string | null;
  source_name?: string | null;
  contact_name: string;
  contact_email: string | null;
  company_name: string | null;
  country: string | null;
  channel: MarketingLeadChannel;
  delivered_to_email: string | null;
  delivered_by: string | null;
  delivered_at: string;
  handoff_note: string | null;
  commercial_stage: CommercialStage;
  quoted_amount_usd: number | null;
  won_amount_usd: number | null;
  won_at: string | null;
  stage_updated_at: string;
  stage_updated_by: string | null;
  odoo_reference: string | null;
  lost_reason: string | null;
  sales_feedback_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface MarketingInvestment {
  id: string;
  incurred_date: string;
  source_id: string | null;
  source_name?: string | null;
  category: InvestmentCategory;
  concept: string;
  amount_usd: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}
