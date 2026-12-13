export type ManageUserAction = 'confirm' | 'edit' | 'delete';
export interface ManageUserRequest {
  action: ManageUserAction;
  userId: string;
  role?: 'admin' | 'supervisor' | 'technician';
  isActive?: boolean;
  fullName?: string;
}
export function validateManageUserRequest(input: unknown, actorId: string): ManageUserRequest;
export function wouldRemoveLastActiveAdmin(
  profile: { role: string; is_active: boolean } | null | undefined,
  action: ManageUserAction,
  activeAdminCount: number,
  edit?: { role?: string; isActive?: boolean },
): boolean;
