export interface RegisterRequest {
  readonly email: string;
  readonly username: string;
  readonly password: string;
}

export interface LoginRequest {
  readonly login: string;
  readonly password: string;
}

export interface RefreshTokenRequest {
  readonly refreshToken: string;
}

export interface LogoutRequest {
  readonly refreshToken: string;
}

export interface UserResponse {
  readonly id: string;
  readonly email: string;
  readonly username: string;
  readonly status: string;
  readonly createdAt: string;
}

export interface AuthTokenResponse {
  readonly user: UserResponse;
  readonly accessToken: string;
  readonly accessTokenExpiresAt: string;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
}
