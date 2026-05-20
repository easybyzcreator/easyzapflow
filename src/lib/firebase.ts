import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { getFirestore, collection, addDoc, updateDoc, doc, query, where, onSnapshot, getDocs, orderBy, serverTimestamp, Timestamp } from 'firebase/firestore';
const firebaseConfig = {
  apiKey: "AIzaSyCfmp8tsLLLakGPo47QOPiSgXboIKTp48o",
  authDomain: "app-whatsleads-easybyz.firebaseapp.com",
  projectId: "app-whatsleads-easybyz",
  storageBucket: "app-whatsleads-easybyz.firebasestorage.app",
  messagingSenderId: "147106566571",
  appId: "1:147106566571:web:c508814ad69f2362f3c2ee",
  measurementId: "G-9VEEJB025F"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/calendar.events');

let cachedAccessToken: string | null = null;

export const signInWithGoogle = async () => {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedAccessToken = credential?.accessToken || null;
  return result;
};

export const getCachedAccessToken = () => cachedAccessToken;

export interface Lead {
  id: string;
  phoneNumber: string;
  name?: string;
  instagram?: string;
  facebook?: string;
  niche: 'beleza' | 'barbearia' | 'alimentacao' | 'outro';
  customNiche?: string;
  source: string;
  status: 'new' | 'contacted' | 'following_up' | 'meeting_scheduled' | 'converted' | 'lost' | 'blacklist';
  lastContactAt?: any;
  notes?: string;
  contextImage?: string;
  ownerId: string;
  createdAt: string;
}

export interface AppConfig {
  id?: string;
  businessContext?: string;
  toneOfVoice?: string;
  faq?: string;
  links?: string;
  messageExamples?: string;
  nicheBelezaInfo?: string;
  nicheBarbeariaInfo?: string;
  nicheAlimentacaoInfo?: string;
  visualStyle?: string;
  ownerId: string;
}

export interface Interaction {
  id?: string;
  type: 'outbound' | 'inbound' | 'note';
  content: string;
  timestamp: any;
  authorId?: string;
}
