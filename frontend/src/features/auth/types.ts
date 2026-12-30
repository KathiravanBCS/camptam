export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'SUPER_ADMIN' | 'OWNER' | 'MEMBER';
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
}
