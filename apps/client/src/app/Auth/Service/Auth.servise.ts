import { Credentials } from '@seasonal-manager/shared-types';
import { getMe, postAuth, postLogout } from '../Dal/Auth.dal';

export const fetchMe = () => getMe();

export const authenticate = (mode: 'login' | 'signup', credentials: Credentials) => postAuth(mode, credentials);

export const logout = () => postLogout();
