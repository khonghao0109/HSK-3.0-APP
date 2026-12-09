import { describe, expect, it } from 'vitest';

import {
  adminUserErrorMessage,
  adminUserRoleLabel,
  adminUserStatusLabel,
  adminUserStatusTone,
  auditActionLabel,
  auditRoleTransitionLabel,
} from './admin-users-values';

describe('admin user labels', () => {
  it('labels roles and statuses in Vietnamese', () => {
    expect(adminUserRoleLabel('user')).toBe('Người học');
    expect(adminUserRoleLabel('admin')).toBe('Quản trị viên');
    expect(adminUserStatusLabel('active')).toBe('Hoạt động');
    expect(adminUserStatusLabel('suspended')).toBe('Đã khoá');
    expect(adminUserStatusLabel('deletion_pending')).toBe('Chờ xoá');
    expect(adminUserStatusTone('suspended')).toBe('suspended');
    expect(adminUserStatusTone('deletion_pending')).toBe('pending');
  });

  it('labels known audit actions and falls back to the raw code', () => {
    expect(auditActionLabel('user.role_changed')).toBe('Đổi vai trò');
    expect(auditActionLabel('user.suspended')).toBe('Khoá tài khoản');
    expect(auditActionLabel('user.unsuspended')).toBe('Mở khoá tài khoản');
    expect(auditActionLabel('account.deletion_requested')).toBe(
      'Yêu cầu xoá tài khoản',
    );
    expect(auditActionLabel('account.deletion_cancelled')).toBe(
      'Huỷ yêu cầu xoá',
    );
    expect(auditActionLabel('media.archived')).toBe('media.archived');
  });

  it('labels the AI access and kill switch audit actions (M7.4d1)', () => {
    expect(auditActionLabel('ai.access_granted')).toBe('Cấp quyền trợ lý AI');
    expect(auditActionLabel('ai.access_revoked')).toBe(
      'Thu hồi quyền trợ lý AI',
    );
    expect(auditActionLabel('ai.runtime_enabled')).toBe('Bật trợ lý AI');
    expect(auditActionLabel('ai.runtime_disabled')).toBe('Tắt trợ lý AI');
  });

  it('renders the role transition detail from roleChange', () => {
    expect(auditRoleTransitionLabel({ from: 'user', to: 'admin' })).toBe(
      'Người học → Quản trị viên',
    );
    expect(auditRoleTransitionLabel(null)).toBeNull();
  });
});

describe('adminUserErrorMessage', () => {
  it('maps every contract error code to a Vietnamese sentence', () => {
    for (const code of [
      'ADMIN_SELF_ACTION_FORBIDDEN',
      'LAST_ADMIN_REQUIRED',
      'USER_NOT_MODIFIABLE',
      'USER_NOT_ACTIVE',
      'USER_NOT_SUSPENDED',
      'USER_NOT_FOUND',
      'USER_DELETION_ALREADY_DUE',
    ]) {
      expect(adminUserErrorMessage(409, code)).not.toMatch(/[a-z]_[a-z]/u);
      expect(adminUserErrorMessage(409, code)).toMatch(/[À-ỹ]/u);
    }
    expect(adminUserErrorMessage(409, 'ADMIN_SELF_ACTION_FORBIDDEN')).toContain(
      'chính mình',
    );
  });

  it('labels the admin-initiated deletion conflict (M1.7d)', () => {
    expect(adminUserErrorMessage(409, 'USER_DELETION_ALREADY_DUE')).toBe(
      'Yêu cầu xoá đã đến hạn, không thể thay đổi.',
    );
  });

  it('covers the remaining A.13 codes through their status fallback', () => {
    expect(adminUserErrorMessage(403, 'FORBIDDEN')).toContain('không có quyền');
    expect(adminUserErrorMessage(401, 'UNAUTHORIZED')).toContain(
      'Phiên đăng nhập',
    );
    expect(adminUserErrorMessage(400, 'REQUEST_VALIDATION_FAILED')).toContain(
      'không hợp lệ',
    );
  });

  it('falls back to status-based sentences for unknown or missing codes', () => {
    expect(adminUserErrorMessage(400, null)).toContain('không hợp lệ');
    expect(adminUserErrorMessage(401, null)).toContain('Phiên đăng nhập');
    expect(adminUserErrorMessage(403, null)).toContain('không có quyền');
    expect(adminUserErrorMessage(404, null)).toContain('Không tìm thấy');
    expect(adminUserErrorMessage(500, 'SOMETHING_NEW')).toContain(
      'Không thực hiện được',
    );
  });
});
