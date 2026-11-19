import { ChangePasswordInput, Credentials } from '@seasonal-manager/shared-types';
import { getMe, postProfile, postChangePassword, postCreateUser, postLogin, postLogout } from './Auth.dal';

export const fetchMe = () => getMe();

export const login = (credentials: Credentials) => postLogin(credentials);

export const createUser = (credentials: Credentials) => postCreateUser(credentials);

export const changePassword = (input: ChangePasswordInput) => postChangePassword(input);

export const logout = () => postLogout();

export const saveProfile = (name: string) => postProfile(name);
