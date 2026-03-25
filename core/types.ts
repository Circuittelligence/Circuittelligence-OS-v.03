export interface Tenant {
  tenant_id: string;
  slug: string;
  display_name: string;
  status: 'active' | 'suspended' | 'disabled';
  environment: string;
  created_at: string;
}

export interface User {
  user_id: string;
  tenant_id: string;
  email: string;
  display_name?: string;
  role: string;
  status: string;
  created_at: string;
}

export interface Session {
  session_id: string;
  tenant_id: string;
  user_id?: string;
  nomen_identity: string;
  status: 'active' | 'idle' | 'expired' | 'revoked';
  started_at: string;
  ended_at?: string;
}
