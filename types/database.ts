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
  | 'added_to_master'     // En Base Maestra
  | 'unresponsive';       // Sin Respuesta / Finalizado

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

export interface Lead {
  id: string;
  company_id: string | null;
  first_name: string;
  last_name: string | null;
  email: string;
  linkedin_url: string | null;
  preferred_language: 'en' | 'es' | 'pt' | 'de' | 'fr';
  interests: string[];
  status: LeadStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  company?: Company;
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
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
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
  company_name?: string;
  company_website?: string;
  company_country?: string;
  linkedin_url?: string;
  preferred_language?: 'en' | 'es' | 'pt' | 'de' | 'fr';
  interests?: string[];
  notes?: string;
  status?: LeadStatus;
  cadence_id?: string;
}
