export interface TechnicianProfile {
  id: string;
  full_name?: string | null;
  email?: string | null;
  role: string;
  is_active: boolean;
}

export function selectableTechnicians(
  role: string,
  profiles: TechnicianProfile[],
  supervisorDirectory: TechnicianProfile[],
): TechnicianProfile[];
