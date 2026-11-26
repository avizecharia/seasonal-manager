import { ChangePasswordInput, Credentials, ForgotPasswordInput, ResetPasswordInput } from '@seasonal-manager/shared-types';
import { getMailStatus, getMe, postForgotPassword, postProfile, postChangePassword, postCreateUser, postLogin, postLogout, postResetPassword } from './Auth.dal';

export const fetchMe = () => getMe();

export const login = (credentials: Credentials) => postLogin(credentials);

export const createUser = (credentials: Credentials) => postCreateUser(credentials);

export const changePassword = (input: ChangePasswordInput) => postChangePassword(input);

export const logout = () => postLogout();

export const saveProfile = (name: string) => postProfile(name);

export const forgotPassword = (input: ForgotPasswordInput) => postForgotPassword(input);

export const resetPassword = (input: ResetPasswordInput) => postResetPassword(input);

export const fetchMailStatus = () => getMailStatus();
