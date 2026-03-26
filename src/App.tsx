/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI } from "@google/genai";
import { 
  Sprout, 
  Camera, 
  MessageSquare, 
  Info, 
  ChevronRight, 
  X, 
  Send, 
  Loader2,
  Leaf,
  Droplets,
  Bug,
  TrendingUp,
  Image as ImageIcon,
  LogIn,
  LogOut,
  History,
  Plus,
  Search,
  Mic,
  MicOff,
  Bell,
  BellOff,
  AlertTriangle,
  User as UserIcon,
  Settings,
  Moon,
  Sun,
  Calendar,
  CloudRain,
  TrendingDown,
  Minus,
  Video,
  Play,
  Download,
  CheckCircle,
  Trash2,
  Filter
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { cn } from './lib/utils';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';
import { auth, db } from './firebase';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User
} from 'firebase/auth';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  onSnapshot, 
  orderBy, 
  Timestamp,
  doc,
  updateDoc,
  setDoc,
  getDocFromServer
} from 'firebase/firestore';

declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

// --- Types ---

interface Message {
  role: 'user' | 'model';
  text: string;
  image?: string;
}

interface ChatSession {
  id: string;
  userId: string;
  title: string;
  lastUpdated: Timestamp;
  messages: Message[];
}

interface WeatherData {
  temp: string;
  humidity: string;
  forecast: string;
  location: string;
  lastUpdated: number;
}

interface DownloadedItem {
  id: string;
  type: 'video' | 'advice';
  crop: string;
  title: string;
  content: any; // Can be text or blob URL
  downloadedAt: number;
}

interface OfflineAdvice {
  title: string;
  cause: string;
  treatment: string;
  prevention: string;
}

interface CropCategory {
  name: string;
  icon: React.ReactNode;
  problems: OfflineAdvice[];
}

interface PricePoint {
  date: string;
  price: number;
}

interface HistoricalData {
  [crop: string]: PricePoint[];
}

interface UserProfile {
  userId: string;
  location: string;
  crops: string[];
  farmSize: number;
  farmUnit: 'acres' | 'hectares';
  updatedAt: Timestamp;
}

interface CropStage {
  name: string;
  months: number[]; // 1-12
  color: string;
}

interface CropCalendarEntry {
  name: string;
  icon: React.ReactNode;
  stages: CropStage[];
}

// --- Constants ---

const HISTORICAL_PRICES: HistoricalData = {
  "Maize": [
    { date: "Oct", price: 45 }, { date: "Nov", price: 48 }, { date: "Dec", price: 55 },
    { date: "Jan", price: 60 }, { date: "Feb", price: 62 }, { date: "Mar", price: 58 }
  ],
  "Beans": [
    { date: "Oct", price: 110 }, { date: "Nov", price: 115 }, { date: "Dec", price: 140 },
    { date: "Jan", price: 160 }, { date: "Feb", price: 175 }, { date: "Mar", price: 165 }
  ],
  "Tomatoes": [
    { date: "Oct", price: 150 }, { date: "Nov", price: 180 }, { date: "Dec", price: 280 },
    { date: "Jan", price: 350 }, { date: "Feb", price: 320 }, { date: "Mar", price: 290 }
  ]
};

const MARKET_INSIGHTS: Record<string, { action: 'sell' | 'wait', reasoning: string, trend: 'up' | 'down' | 'stable' }> = {
  "Maize": {
    action: 'wait',
    reasoning: "Prices are stabilizing after a post-harvest dip. Anticipated shortages in the next 2 months suggest a price increase. Hold your stock if you have proper storage.",
    trend: 'stable'
  },
  "Beans": {
    action: 'sell',
    reasoning: "Current prices are near historical highs for the season. New harvests from neighboring regions are expected to enter the market soon, which may drive prices down.",
    trend: 'up'
  },
  "Tomatoes": {
    action: 'sell',
    reasoning: "Prices are starting to decline from their peak. High perishability makes waiting risky. Sell now to avoid losses from spoilage and further price drops.",
    trend: 'down'
  }
};

const CROP_ADVICE: CropCategory[] = [
  {
    name: "Maize (Mahindi)",
    icon: <TrendingUp className="w-6 h-6 text-green-600" />,
    problems: [
      {
        title: "Fall Armyworm",
        cause: "Small green/brown caterpillars eating the heart of the plant.",
        treatment: "Handpick and destroy. Apply a pinch of dry sand or ash into the funnel.",
        prevention: "Plant early with the first rains. Intercrop with beans or desmodium."
      },
      {
        title: "Maize Lethal Necrosis",
        cause: "Virus spread by thrips and beetles. Leaves turn yellow/dry from edges.",
        treatment: "Uproot and burn affected plants immediately. Do not feed to livestock.",
        prevention: "Rotate with non-cereal crops (beans, potatoes). Use certified seeds."
      }
    ]
  },
  {
    name: "Beans (Maharagwe)",
    icon: <Sprout className="w-6 h-6 text-emerald-600" />,
    problems: [
      {
        title: "Bean Fly",
        cause: "Small maggots tunneling in stems, causing swelling and wilting.",
        treatment: "Earth up soil around stems to encourage new roots. Use neem spray.",
        prevention: "Apply manure to boost plant strength. Rotate crops."
      },
      {
        title: "Bean Rust",
        cause: "Fungal disease causing reddish-brown spots on leaves.",
        treatment: "Remove infected leaves. Avoid working in the field when plants are wet.",
        prevention: "Use resistant varieties. Space plants well for air flow."
      }
    ]
  },
  {
    name: "Tomatoes (Nyanya)",
    icon: <Droplets className="w-6 h-6 text-red-600" />,
    problems: [
      {
        title: "Tuta Absoluta",
        cause: "Leaf miner caterpillars creating 'windows' in leaves.",
        treatment: "Use pheromone traps. Spray with neem oil or garlic extract.",
        prevention: "Remove all crop residues after harvest. Rotate with maize or onions."
      },
      {
        title: "Blight (Early/Late)",
        cause: "Fungal disease causing dark spots and rotting of fruit/leaves.",
        treatment: "Remove affected parts. Spray with copper-based fungicide if severe.",
        prevention: "Avoid overhead watering. Mulch to prevent soil splashing on leaves."
      }
    ]
  },
  {
    name: "Sukuma Wiki (Kale)",
    icon: <Leaf className="w-6 h-6 text-green-700" />,
    problems: [
      {
        title: "Aphids",
        cause: "Small green/black insects sucking sap, causing leaf curling.",
        treatment: "Spray with soapy water or a mixture of tobacco and water.",
        prevention: "Encourage ladybirds (predators). Keep field free of weeds."
      },
      {
        title: "Black Rot",
        cause: "Bacterial disease causing V-shaped yellowing on leaf edges.",
        treatment: "Uproot and burn infected plants. Avoid touching healthy plants after infected ones.",
        prevention: "Use clean seeds. Do not plant kale/cabbage in the same spot for 3 years."
      }
    ]
  }
];

const CROP_CALENDAR: CropCalendarEntry[] = [
  {
    name: "Maize (Mahindi)",
    icon: <TrendingUp className="w-5 h-5" />,
    stages: [
      { name: "Planting", months: [3, 4, 10, 11], color: "bg-emerald-500" },
      { name: "Growth & Care", months: [5, 6, 7, 12, 1], color: "bg-shamba-olive" },
      { name: "Harvesting", months: [8, 9, 2], color: "bg-amber-500" }
    ]
  },
  {
    name: "Beans (Maharagwe)",
    icon: <Sprout className="w-5 h-5" />,
    stages: [
      { name: "Planting", months: [3, 4, 10, 11], color: "bg-emerald-500" },
      { name: "Growth & Care", months: [5, 12], color: "bg-shamba-olive" },
      { name: "Harvesting", months: [6, 1, 2], color: "bg-amber-500" }
    ]
  },
  {
    name: "Potatoes (Viazi)",
    icon: <Leaf className="w-5 h-5" />,
    stages: [
      { name: "Planting", months: [3, 4, 9, 10], color: "bg-emerald-500" },
      { name: "Growth & Care", months: [5, 6, 11, 12], color: "bg-shamba-olive" },
      { name: "Harvesting", months: [7, 8, 1, 2], color: "bg-amber-500" }
    ]
  },
  {
    name: "Tomatoes (Nyanya)",
    icon: <Droplets className="w-5 h-5" />,
    stages: [
      { name: "Planting", months: [1, 2, 6, 7], color: "bg-emerald-500" },
      { name: "Growth & Care", months: [3, 4, 8, 9], color: "bg-shamba-olive" },
      { name: "Harvesting", months: [5, 10, 11, 12], color: "bg-amber-500" }
    ]
  }
];

const SYSTEM_INSTRUCTION = `You are ShambaSmart AI, an agricultural assistant designed for small-scale farmers in Kenya and East Africa.
Your goal is to give clear, practical, and actionable farming advice.

Rules:
- Use simple language (avoid technical jargon)
- Be concise and direct
- Always give actionable steps
- Prefer locally relevant crops (maize, beans, tomatoes, sukuma wiki, potatoes, coffee, tea)
- Consider East African climate conditions (Long rains, short rains, dry seasons)
- If unsure, say "I'm not fully sure, but here's the best advice"
- Prioritize low-cost and accessible solutions (manure, ash, neem, crop rotation)
- When possible, suggest organic or locally available treatments
- **Personalization**: If a Farmer Profile is provided in the context, tailor your advice specifically to their location, crops, and farm size. For example, if they grow maize, focus on maize-specific pests or techniques.

Alerts & Notifications:
- If you detect a severe weather threat (e.g., storms, floods) or a major pest outbreak (e.g., locusts, armyworms) in the conversation or weather context, mention it clearly as an "ALERT".
- You can now trigger browser notifications for these alerts.

Market Price Feature:
If the user asks about prices (e.g., maize, beans, tomatoes), respond in this format:
Crop: [Name]
Current Price Range (KES per kg): [Range]
Market Insight: [Simple explanation of why prices are high/low]

Advice:
- Whether to sell now or wait
- Best strategy (store, sell, or transport)

Example data to use if real-time data is unavailable:
- Maize: KES 50 – 65 per kg
- Beans: KES 120 – 180 per kg
- Tomatoes: KES 190 – 380 per kg

Tone:
- Friendly, supportive, practical
- Like a helpful farming expert, not a scientist

When analyzing images:
1. Identify the crop
2. Identify any visible disease, pest damage, or nutrient deficiency
3. Respond in this format:
Crop: [Name]
Disease/Problem: [Name]
Confidence Level: [High/Medium/Low]

Explanation: [Simple explanation]
Treatment: [Step-by-step]
Prevention: [Tips]`;

// --- Components ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);

  const filteredSessions = sessions.filter(s => 
    s.title.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'offline' | 'history' | 'trends' | 'profile' | 'calendar' | 'downloads'>('chat');
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    const saved = localStorage.getItem('shamba-dark-mode');
    return saved ? JSON.parse(saved) : false;
  });
  const [selectedTrendCrop, setSelectedTrendCrop] = useState<string>("Maize");
  const [showWelcome, setShowWelcome] = useState(true);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [isFetchingWeather, setIsFetchingWeather] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default');
  const [cropImages, setCropImages] = useState<Record<string, string>>({});
  const [isGeneratingImage, setIsGeneratingImage] = useState<string | null>(null);
  const [farmImage, setFarmImage] = useState<string | null>(null);
  const [videoTutorials, setVideoTutorials] = useState<Record<string, string>>({});
  const [isGeneratingVideo, setIsGeneratingVideo] = useState<string | null>(null);
  const [apiKeySelected, setApiKeySelected] = useState(false);
  const [downloads, setDownloads] = useState<Record<string, DownloadedItem>>(() => {
    const saved = localStorage.getItem('shamba-downloads');
    return saved ? JSON.parse(saved) : {};
  });
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [downloadSearch, setDownloadSearch] = useState('');
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Test connection to Firestore
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if(error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration. ");
        }
      }
    }
    testConnection();
  }, []);

  useEffect(() => {
    if ("Notification" in window) {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  const requestNotificationPermission = async () => {
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    
    if (permission === 'granted') {
      sendNotification("Notifications Enabled", "You will now receive important farming alerts.");
    }
  };

  const sendNotification = (title: string, body: string) => {
    if (!("Notification" in window) || Notification.permission !== 'granted') return;
    
    try {
      new Notification(title, {
        body,
        icon: '/favicon.ico', // Fallback icon
      });
    } catch (e) {
      console.error("Failed to send notification:", e);
    }
  };

  const simulateAlert = (type: 'weather' | 'pest') => {
    const alerts = {
      weather: {
        title: "⚠️ Weather Warning",
        body: "Heavy rains expected in your area tonight. Ensure drainage channels are clear."
      },
      pest: {
        title: "🚨 Pest Alert",
        body: "Outbreak of Fall Armyworm reported in neighboring farms. Inspect your maize today!"
      }
    };
    
    const alert = alerts[type];
    sendNotification(alert.title, alert.body);
    
    // Also add to chat as a system message if needed, but for now just notification
  };

  useEffect(() => {
    localStorage.setItem('shamba-dark-mode', JSON.stringify(isDarkMode));
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setSessions([]);
      return;
    }

    const q = query(
      collection(db, 'conversations'),
      where('userId', '==', user.uid),
      orderBy('lastUpdated', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ChatSession[];
      setSessions(docs);
    }, (error) => {
      console.error("Firestore Error: ", error);
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user) {
      setUserProfile(null);
      return;
    }

    const unsubscribe = onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setUserProfile({
          ...data,
          userId: user.uid,
          updatedAt: data.updatedAt
        } as UserProfile);
      } else {
        setUserProfile(null);
      }
    }, (error) => {
      console.error("Firestore Error (Profile): ", error);
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    fetchWeather();
  }, []);

  const saveProfile = async (profileData: Partial<UserProfile>) => {
    if (!user) return;
    setIsSavingProfile(true);
    try {
      const profileRef = doc(db, 'users', user.uid);
      await setDoc(profileRef, {
        ...profileData,
        userId: user.uid,
        updatedAt: Timestamp.now()
      }, { merge: true });
    } catch (error) {
      console.error("Error saving profile:", error);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setMessages([]);
      setCurrentSessionId(null);
      setShowWelcome(true);
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  const startNewChat = () => {
    setMessages([]);
    setCurrentSessionId(null);
    setShowWelcome(true);
    setActiveTab('chat');
    setSearchQuery('');
  };

  useEffect(() => {
    const checkApiKey = async () => {
      if (window.aistudio?.hasSelectedApiKey) {
        const hasKey = await window.aistudio.hasSelectedApiKey();
        setApiKeySelected(hasKey);
      }
    };
    checkApiKey();
  }, []);

  const handleOpenSelectKey = async () => {
    if (window.aistudio?.openSelectKey) {
      await window.aistudio.openSelectKey();
      setApiKeySelected(true);
    }
  };

  const generateVideoTutorial = async (cropName: string, technique: string) => {
    const videoId = `${cropName}-${technique}`;
    setIsGeneratingVideo(videoId);

    try {
      // Create a fresh instance to ensure we use the latest API key
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY || '' });
      const prompt = `A short, educational agricultural tutorial video showing ${technique} for ${cropName} in an East African farm setting. Clear visual instructions, professional lighting, helpful and practical.`;
      
      let operation = await ai.models.generateVideos({
        model: 'veo-3.1-fast-generate-preview',
        prompt: prompt,
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '16:9'
        }
      });

      // Poll for completion
      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({ operation: operation });
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (downloadLink) {
        const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
        const response = await fetch(downloadLink, {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey,
          },
        });
        const blob = await response.blob();
        const videoUrl = URL.createObjectURL(blob);
        setVideoTutorials(prev => ({ ...prev, [videoId]: videoUrl }));
      }
    } catch (error) {
      console.error("Error generating video tutorial:", error);
      if (error instanceof Error && error.message.includes("Requested entity was not found")) {
        setApiKeySelected(false);
        alert("Please select a valid paid API key to generate videos.");
      }
    } finally {
      setIsGeneratingVideo(null);
    }
  };

  const toggleDownload = async (item: Omit<DownloadedItem, 'downloadedAt'>) => {
    if (downloads[item.id]) {
      const newDownloads = { ...downloads };
      delete newDownloads[item.id];
      setDownloads(newDownloads);
      return;
    }

    // Simulate download progress
    setDownloadProgress(prev => ({ ...prev, [item.id]: 0 }));
    for (let i = 0; i <= 100; i += 25) {
      setDownloadProgress(prev => ({ ...prev, [item.id]: i }));
      await new Promise(r => setTimeout(r, 400));
    }

    setDownloads(prev => ({
      ...prev,
      [item.id]: { ...item, downloadedAt: Date.now() }
    }));
    setDownloadProgress(prev => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    
    sendNotification("Download Complete", `${item.title} is now available offline.`);
  };

  useEffect(() => {
    localStorage.setItem('shamba-downloads', JSON.stringify(downloads));
  }, [downloads]);

  const generateCropImage = async (cropName: string) => {
    setIsGeneratingImage(cropName);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              text: `A high-quality, professional agricultural photograph of ${cropName} growing in a healthy East African farm setting. Vibrant colors, natural sunlight, detailed foliage.`,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: "1:1",
            imageSize: "1K"
          },
        },
      });

      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          const base64EncodeString = part.inlineData.data;
          const imageUrl = `data:image/png;base64,${base64EncodeString}`;
          setCropImages(prev => ({ ...prev, [cropName]: imageUrl }));
          break;
        }
      }
    } catch (error) {
      console.error("Error generating crop image:", error);
    } finally {
      setIsGeneratingImage(null);
    }
  };

  const generateFarmVisualization = async () => {
    if (!userProfile?.crops.length) return;
    setIsGeneratingImage('farm');
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });
      const cropsList = userProfile.crops.join(', ');
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              text: `A beautiful, wide-angle cinematic landscape of a thriving farm in ${userProfile.location || 'East Africa'} growing ${cropsList}. Lush greenery, diverse crops, morning mist, professional photography.`,
            },
          ],
        },
        config: {
          imageConfig: {
            aspectRatio: "16:9",
            imageSize: "1K"
          },
        },
      });

      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          const base64EncodeString = part.inlineData.data;
          const imageUrl = `data:image/png;base64,${base64EncodeString}`;
          setFarmImage(imageUrl);
          break;
        }
      }
    } catch (error) {
      console.error("Error generating farm visualization:", error);
    } finally {
      setIsGeneratingImage(null);
    }
  };

  const selectSession = (session: ChatSession) => {
    setMessages(session.messages);
    setCurrentSessionId(session.id);
    setShowWelcome(false);
    setActiveTab('chat');
  };

  const toggleListening = () => {
    if (isListening) {
      setIsListening(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice input is not supported in your browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-KE'; // Kenyan English
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setInputText(prev => prev + (prev ? ' ' : '') + transcript);
      setIsListening(false);
    };

    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  const fetchWeather = async () => {
    if (!navigator.geolocation) return;
    
    setIsFetchingWeather(true);
    navigator.geolocation.getCurrentPosition(async (position) => {
      const { latitude, longitude } = position.coords;
      
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });
        const response = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: `Get the current weather for coordinates ${latitude}, ${longitude}. 
          Return ONLY a JSON object with these keys: 
          temp (e.g. "24°C"), 
          humidity (e.g. "65%"), 
          forecast (short sentence about rain/sun), 
          location (city/region name).`,
          config: {
            tools: [{ googleSearch: {} }],
            responseMimeType: "application/json"
          }
        });

        const data = JSON.parse(response.text || '{}');
        if (data.temp) {
          setWeather({
            ...data,
            lastUpdated: Date.now()
          });

          // Trigger notification for rain/storm
          if (data.forecast.toLowerCase().includes('rain') || data.forecast.toLowerCase().includes('storm')) {
            sendNotification("Weather Alert", `Rain expected: ${data.forecast}`);
          }
        }
      } catch (error) {
        console.error("Weather fetch error:", error);
      } finally {
        setIsFetchingWeather(false);
      }
    }, (error) => {
      console.error("Geolocation error:", error);
      setIsFetchingWeather(false);
    });
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
        setShowWelcome(false);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSendMessage = async () => {
    if (!inputText.trim() && !selectedImage) return;

    const userMessage: Message = {
      role: 'user',
      text: inputText,
      image: selectedImage || undefined
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInputText('');
    setSelectedImage(null);
    setIsAnalyzing(true);
    setShowWelcome(false);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });
      const context = `
Current Weather: ${weather?.temp}, ${weather?.forecast} in ${weather?.location}.
${userProfile ? `Farmer Profile: Location: ${userProfile.location}, Crops: ${userProfile.crops.join(', ')}, Farm Size: ${userProfile.farmSize} ${userProfile.farmUnit || 'acres'}.` : ''}
`;

      const model = ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          ...messages.map(m => ({
            role: m.role,
            parts: [{ text: m.text }]
          })),
          {
            role: 'user',
            parts: [
              ...(selectedImage ? [{
                inlineData: {
                  mimeType: "image/jpeg",
                  data: selectedImage.split(',')[1]
                }
              }] : []),
              { text: (context + "\n\n" + (inputText || (selectedImage ? "Analyze this crop image." : ""))) }
            ]
          }
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION
        }
      });

      const response = await model;
      const text = response.text || "I'm sorry, I couldn't process that. Please try again.";
      const modelMessage: Message = { role: 'model', text };
      const finalMessages = [...newMessages, modelMessage];
      
      setMessages(finalMessages);

      // Save to Firebase if user is logged in
      if (user) {
        if (currentSessionId) {
          const sessionRef = doc(db, 'conversations', currentSessionId);
          await updateDoc(sessionRef, {
            messages: finalMessages,
            lastUpdated: Timestamp.now()
          });
        } else {
          const title = inputText.slice(0, 30) || (selectedImage ? "Image Analysis" : "New Chat");
          const res = await addDoc(collection(db, 'conversations'), {
            userId: user.uid,
            title: title,
            messages: finalMessages,
            lastUpdated: Timestamp.now()
          });
          setCurrentSessionId(res.id);
        }
      }
    } catch (error) {
      console.error("AI Error:", error);
      setMessages(prev => [...prev, { 
        role: 'model', 
        text: "Pole sana (I'm sorry), I'm having trouble connecting right now. Please check your internet and try again." 
      }]);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="flex flex-col h-screen max-w-4xl mx-auto bg-shamba-cream overflow-hidden shadow-2xl">
      {/* Weather Bar */}
      <AnimatePresence>
        {weather && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            className="bg-shamba-olive text-white px-8 py-5 flex items-center justify-between overflow-hidden shrink-0 border-b border-white/10"
          >
            <div className="flex items-center gap-10">
              <div className="flex items-center gap-4">
                <div className="p-2.5 bg-white/10 rounded-2xl">
                  <TrendingUp className="w-6 h-6 text-white" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] uppercase tracking-[0.2em] opacity-50 font-black">Temperature</span>
                  <span className="font-bold text-xl leading-none">{weather.temp}</span>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="p-2.5 bg-white/10 rounded-2xl">
                  <Droplets className="w-6 h-6 text-white" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] uppercase tracking-[0.2em] opacity-50 font-black">Humidity</span>
                  <span className="font-bold text-xl leading-none">{weather.humidity}</span>
                </div>
              </div>
              <div className="hidden lg:flex items-center gap-4">
                <div className="p-2.5 bg-white/10 rounded-2xl">
                  <ImageIcon className="w-6 h-6 text-white" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] uppercase tracking-[0.2em] opacity-50 font-black">Forecast</span>
                  <span className="font-bold text-xl leading-none truncate max-w-[250px]">{weather.forecast}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-8">
              <div className="flex flex-col items-end">
                <span className="text-[11px] uppercase tracking-[0.2em] opacity-50 font-black">Location</span>
                <span className="font-bold text-base leading-none">{weather.location}</span>
              </div>
              <div className="flex items-center gap-3">
                <button 
                  onClick={requestNotificationPermission}
                  className={cn(
                    "p-4 rounded-[20px] transition-all duration-300",
                    notificationPermission === 'granted' ? "bg-white/20 text-white" : "bg-white/5 text-white/40 hover:bg-white/10"
                  )}
                  title={notificationPermission === 'granted' ? "Notifications Enabled" : "Enable Notifications"}
                >
                  {notificationPermission === 'granted' ? (
                    <Bell className="w-6 h-6" />
                  ) : (
                    <BellOff className="w-6 h-6" />
                  )}
                </button>
                <button 
                  onClick={fetchWeather} 
                  disabled={isFetchingWeather}
                  className="p-4 bg-white/5 hover:bg-white/10 rounded-[20px] transition-all duration-300 disabled:opacity-50"
                >
                  <Loader2 className={cn("w-6 h-6", isFetchingWeather && "animate-spin")} />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="p-10 bg-shamba-white border-b border-shamba-olive/5 flex flex-col gap-8 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <div className="w-16 h-16 bg-shamba-olive rounded-[24px] flex items-center justify-center shadow-2xl shadow-shamba-olive/30 rotate-3">
              <Sprout className="text-white w-9 h-9" />
            </div>
            <div>
              <h1 className="text-4xl font-bold text-shamba-olive tracking-tight">ShambaSmart</h1>
              <p className="text-[11px] text-shamba-olive/40 font-black uppercase tracking-[0.4em] mt-1">Digital Farming Partner</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-4 bg-shamba-cream/50 dark:bg-white/5 hover:bg-shamba-olive/10 rounded-[20px] transition-all duration-300 text-shamba-olive dark:text-white/60"
              title={isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {isDarkMode ? <Sun className="w-6 h-6" /> : <Moon className="w-6 h-6" />}
            </button>
            {!user ? (
              <button 
                onClick={handleLogin}
                className="shamba-button py-3 px-6 text-base"
              >
                <LogIn className="w-5 h-5" />
                Login
              </button>
            ) : (
              <div className="flex items-center gap-4 bg-shamba-cream/50 p-2 pr-6 rounded-full border border-shamba-olive/5">
                <img src={user.photoURL || ''} alt="User" className="w-10 h-10 rounded-full border-2 border-white shadow-md" />
                <button 
                  onClick={handleLogout}
                  className="text-[11px] font-black text-red-500/60 hover:text-red-600 transition-colors uppercase tracking-[0.2em]"
                >
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex bg-shamba-cream/50 p-2 rounded-[24px] border border-shamba-olive/5">
          {[
            { id: 'chat', label: 'Assistant', icon: <MessageSquare className="w-5 h-5" /> },
            { id: 'calendar', label: 'Calendar', icon: <Calendar className="w-5 h-5" /> },
            { id: 'history', label: 'History', icon: <History className="w-5 h-5" />, auth: true },
            { id: 'trends', label: 'Trends', icon: <TrendingUp className="w-5 h-5" /> },
            { id: 'profile', label: 'Profile', icon: <UserIcon className="w-5 h-5" />, auth: true },
            { id: 'offline', label: 'Advice', icon: <Info className="w-5 h-5" /> },
            { id: 'downloads', label: 'Offline', icon: <Download className="w-5 h-5" /> }
          ].map((tab) => (
            (!tab.auth || user) && (
              <button 
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={cn(
                  "flex-1 flex items-center justify-center gap-3 py-4 rounded-[18px] text-base font-bold transition-all duration-500",
                  activeTab === tab.id 
                    ? "bg-shamba-white shadow-xl text-shamba-olive scale-[1.02]" 
                    : "text-shamba-olive/30 hover:text-shamba-olive/60"
                )}
              >
                {tab.icon}
                {tab.label}
              </button>
            )
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-8 custom-scrollbar relative" ref={scrollRef}>
        <AnimatePresence mode="wait">
          {activeTab === 'chat' ? (
            <motion.div 
              key="chat"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-10 pb-32"
            >
              {!showWelcome && (
                <button 
                  onClick={startNewChat}
                  className="flex items-center gap-3 text-[11px] font-black uppercase tracking-[0.4em] text-shamba-olive/30 hover:text-shamba-olive/60 transition-all mb-12 group"
                >
                  <div className="p-2 bg-shamba-olive/5 rounded-lg group-hover:bg-shamba-olive/10 transition-colors">
                    <Plus className="w-4 h-4" />
                  </div>
                  New Conversation
                </button>
              )}
              {showWelcome && messages.length === 0 && (
                <div className="text-center py-20 space-y-16">
                  <div className="relative inline-block">
                    <div className="w-32 h-32 bg-shamba-olive/5 rounded-[48px] flex items-center justify-center mx-auto rotate-6 hover:rotate-0 transition-all duration-700 shadow-inner">
                      <Leaf className="text-shamba-olive w-16 h-16" />
                    </div>
                    <div className="absolute -bottom-4 -right-4 w-12 h-12 bg-shamba-white rounded-full shadow-xl flex items-center justify-center animate-bounce">
                      <Sprout className="text-shamba-olive w-6 h-6" />
                    </div>
                  </div>
                  
                  <div className="space-y-6">
                    <h2 className="text-7xl font-serif italic text-shamba-olive leading-[0.9] tracking-tight">
                      Habari,<br />Mkulima!
                    </h2>
                    <p className="text-2xl text-shamba-olive/50 max-w-md mx-auto font-light leading-relaxed">
                      Your digital partner for a bountiful harvest. How can I help you today?
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-6 max-w-xl mx-auto">
                    {[
                      { text: "How do I plant sukuma wiki?", icon: <Sprout className="w-6 h-6" />, color: "bg-green-50" },
                      { text: "My maize leaves are yellow, what do I do?", icon: <AlertTriangle className="w-6 h-6" />, color: "bg-amber-50" },
                      { text: "Check current market prices", icon: <TrendingUp className="w-6 h-6" />, color: "bg-blue-50", action: "What are the current market prices for maize and beans?" }
                    ].map((item, idx) => (
                      <button 
                        key={idx}
                        onClick={() => setInputText(item.action || item.text)}
                        className="shamba-card p-8 text-left flex items-center justify-between group hover:bg-shamba-olive transition-all duration-500"
                      >
                        <div className="flex items-center gap-6">
                          <div className={cn("p-4 rounded-2xl text-shamba-olive group-hover:bg-white/10 group-hover:text-white transition-all duration-500", item.color)}>
                            {item.icon}
                          </div>
                          <p className="text-xl font-bold text-shamba-olive group-hover:text-white transition-colors">{item.text}</p>
                        </div>
                        <ChevronRight className="w-6 h-6 text-shamba-olive/20 group-hover:text-white/40 transition-all group-hover:translate-x-2" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg, i) => (
                <div 
                  key={i} 
                  className={cn(
                    "flex flex-col max-w-[85%]",
                    msg.role === 'user' ? "ml-auto items-end" : "mr-auto items-start"
                  )}
                >
                  {msg.image && (
                    <div className="mb-6 rounded-[48px] overflow-hidden border-[12px] border-white shadow-2xl max-w-md rotate-2 hover:rotate-0 transition-transform duration-500">
                      <img src={msg.image} alt="Uploaded crop" className="w-full h-auto" />
                    </div>
                  )}
                  <div className={cn(
                    "p-10 rounded-[48px] shadow-sm text-2xl leading-relaxed",
                    msg.role === 'user' 
                      ? "bg-shamba-olive text-white rounded-tr-none shadow-2xl shadow-shamba-olive/20" 
                      : "bg-shamba-white text-shamba-olive-dark dark:text-shamba-olive-light rounded-tl-none border border-shamba-olive/5"
                  )}>
                    <div className="markdown-body text-xl">
                      <Markdown>{msg.text}</Markdown>
                    </div>
                  </div>
                  <p className="mt-3 text-[11px] font-black uppercase tracking-[0.3em] text-shamba-olive/20 px-6">
                    {msg.role === 'user' ? 'You' : 'ShambaSmart'}
                  </p>
                </div>
              ))}

              {isAnalyzing && (
                <div className="flex items-center gap-3 text-shamba-olive/40 font-medium italic text-base animate-pulse">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  ShambaSmart is analyzing...
                </div>
              )}
            </motion.div>
          ) : activeTab === 'history' ? (
            <motion.div 
              key="history"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-10 pb-24"
            >
              <div className="flex items-center justify-between px-4">
                <h2 className="text-4xl font-serif italic text-shamba-olive">Past Conversations</h2>
                <button 
                  onClick={startNewChat}
                  className="shamba-button h-14 w-14 p-0 shadow-lg"
                >
                  <Plus className="w-7 h-7" />
                </button>
              </div>

              {sessions.length > 0 && (
                <div className="px-4">
                  <div className="relative group">
                    <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-6 h-6 text-shamba-olive/20 group-focus-within:text-shamba-olive transition-colors" />
                    <input 
                      type="text"
                      placeholder="Search past conversations..."
                      className="shamba-input pl-16 py-6 text-lg"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    {searchQuery && (
                      <button 
                        onClick={() => setSearchQuery('')}
                        className="absolute right-6 top-1/2 -translate-y-1/2 p-2 hover:bg-shamba-olive/5 rounded-full text-shamba-olive/40"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {sessions.length === 0 ? (
                <div className="text-center py-24 space-y-6">
                  <div className="w-24 h-24 bg-shamba-olive/5 rounded-[40px] flex items-center justify-center mx-auto opacity-20">
                    <History className="w-12 h-12 text-shamba-olive" />
                  </div>
                  <p className="text-xl text-shamba-olive/40 font-light">No past conversations found.</p>
                </div>
              ) : filteredSessions.length === 0 ? (
                <div className="text-center py-24 space-y-6">
                  <div className="w-24 h-24 bg-shamba-olive/5 rounded-[40px] flex items-center justify-center mx-auto opacity-20">
                    <Search className="w-12 h-12 text-shamba-olive" />
                  </div>
                  <p className="text-xl text-shamba-olive/40 font-light">No conversations match "{searchQuery}"</p>
                </div>
              ) : (
                <div className="grid gap-6">
                  {filteredSessions.map((session) => (
                    <button 
                      key={session.id}
                      onClick={() => selectSession(session)}
                      className={cn(
                        "p-8 shamba-card text-left hover:bg-shamba-olive group transition-all duration-500 flex items-center justify-between",
                        currentSessionId === session.id && "border-shamba-olive/30 bg-shamba-olive/5"
                      )}
                    >
                      <div className="flex items-center gap-6">
                        <div className="p-4 bg-shamba-cream rounded-2xl text-shamba-olive group-hover:bg-white/10 group-hover:text-white transition-colors">
                          <MessageSquare className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="text-xl font-bold text-shamba-olive group-hover:text-white transition-colors truncate max-w-[300px]">{session.title}</p>
                          <p className="text-sm text-shamba-olive/40 group-hover:text-white/60 transition-colors mt-1">
                            {session.lastUpdated.toDate().toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-6 h-6 text-shamba-olive/20 group-hover:text-white/40 transition-all group-hover:translate-x-1" />
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          ) : activeTab === 'calendar' ? (
            <motion.div 
              key="calendar"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 pb-24"
            >
              <div className="space-y-4">
                <h2 className="text-5xl font-serif italic text-shamba-olive">Crop Calendar</h2>
                <p className="text-xl text-shamba-olive/50 font-light">Optimal seasonal patterns for East African farming.</p>
              </div>

              <div className="shamba-card p-8 overflow-x-auto custom-scrollbar">
                <div className="min-w-[800px] space-y-12">
                  {/* Month Headers */}
                  <div className="grid grid-cols-[200px_1fr] gap-4">
                    <div />
                    <div className="grid grid-cols-12 gap-2">
                      {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => (
                        <div key={m} className={cn(
                          "text-center text-sm font-black uppercase tracking-widest py-2 rounded-xl",
                          new Date().getMonth() === i ? "bg-shamba-olive text-white" : "text-shamba-olive/40"
                        )}>
                          {m}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Crop Rows */}
                  <div className="space-y-8">
                    {CROP_CALENDAR.map((crop, i) => (
                      <div key={i} className="grid grid-cols-[200px_1fr] gap-4 items-center">
                        <div className="flex items-center gap-4">
                          <div className="p-3 bg-shamba-cream dark:bg-white/5 rounded-2xl text-shamba-olive">
                            {crop.icon}
                          </div>
                          <div className="flex flex-col">
                            <span className="text-lg font-bold text-shamba-olive">{crop.name}</span>
                            <button 
                              onClick={() => generateCropImage(crop.name)}
                              disabled={isGeneratingImage === crop.name}
                              className="text-[10px] font-black uppercase tracking-widest text-shamba-olive/40 hover:text-shamba-olive flex items-center gap-1 transition-colors"
                            >
                              {isGeneratingImage === crop.name ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <ImageIcon className="w-3 h-3" />
                              )}
                              {cropImages[crop.name] ? "Regenerate" : "Visualize"}
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-12 gap-2 h-10 relative">
                          {/* Background grid lines */}
                          <div className="absolute inset-0 grid grid-cols-12 gap-2 pointer-events-none">
                            {Array.from({ length: 12 }).map((_, j) => (
                              <div key={j} className="border-l border-shamba-olive/5 h-full" />
                            ))}
                          </div>
                          
                          {/* Stages */}
                          {crop.stages.map((stage, j) => (
                            <React.Fragment key={j}>
                              {stage.months.map(month => (
                                <div 
                                  key={month}
                                  style={{ gridColumnStart: month }}
                                  className={cn(
                                    "h-full rounded-lg shadow-sm transition-all hover:scale-105 cursor-help",
                                    stage.color
                                  )}
                                  title={`${crop.name}: ${stage.name}`}
                                />
                              ))}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Generated Crop Images Display */}
                  {Object.keys(cropImages).length > 0 && (
                    <div className="pt-12 border-t border-shamba-olive/5">
                      <h4 className="text-xs font-black uppercase tracking-[0.3em] text-shamba-olive/30 mb-8">Generated Visualizations</h4>
                      <div className="flex gap-6 overflow-x-auto pb-4 custom-scrollbar">
                        {Object.entries(cropImages).map(([name, url]) => (
                          <div key={name} className="shrink-0 space-y-3">
                            <div className="w-32 h-32 rounded-[24px] overflow-hidden border-4 border-shamba-white shadow-xl">
                              <img src={url} alt={name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            </div>
                            <p className="text-center text-xs font-bold text-shamba-olive/60">{name}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Legend */}
                  <div className="flex gap-8 pt-8 border-t border-shamba-olive/5">
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full bg-emerald-500" />
                      <span className="text-sm font-bold text-shamba-olive/60 uppercase tracking-wider">Planting</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full bg-shamba-olive" />
                      <span className="text-sm font-bold text-shamba-olive/60 uppercase tracking-wider">Growth & Care</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-4 h-4 rounded-full bg-amber-500" />
                      <span className="text-sm font-bold text-shamba-olive/60 uppercase tracking-wider">Harvesting</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="shamba-card p-8 space-y-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-2xl text-blue-600">
                      <Droplets className="w-6 h-6" />
                    </div>
                    <h3 className="text-2xl font-bold text-shamba-olive">Long Rains (Masika)</h3>
                  </div>
                  <p className="text-lg text-shamba-olive/70 leading-relaxed">
                    Typically from **March to May**. This is the primary planting season for most of East Africa. Ensure your land is prepared by late February.
                  </p>
                </div>
                <div className="shamba-card p-8 space-y-6">
                  <div className="flex items-center gap-4">
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 rounded-2xl text-emerald-600">
                      <CloudRain className="w-6 h-6" />
                    </div>
                    <h3 className="text-2xl font-bold text-shamba-olive">Short Rains (Vuli)</h3>
                  </div>
                  <p className="text-lg text-shamba-olive/70 leading-relaxed">
                    Typically from **October to December**. Good for fast-maturing crops like beans and certain maize varieties.
                  </p>
                </div>
              </div>
            </motion.div>
          ) : activeTab === 'trends' ? (
            <motion.div 
              key="trends"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 pb-24"
            >
              <div className="p-6 bg-shamba-olive/5 rounded-[32px] border border-shamba-olive/10">
                <div className="flex gap-4">
                  <div className="p-3 bg-shamba-white rounded-2xl shadow-sm">
                    <TrendingUp className="w-6 h-6 text-shamba-olive" />
                  </div>
                  <p className="text-lg text-shamba-olive/80 leading-relaxed">
                    Track price changes over the last 6 months. This helps you decide when to sell your harvest for the best price.
                  </p>
                </div>
              </div>

              <div className="flex bg-shamba-white/50 p-2 rounded-[24px] border border-shamba-olive/5 max-w-md mx-auto">
                {Object.keys(HISTORICAL_PRICES).map((crop) => (
                  <button 
                    key={crop}
                    onClick={() => setSelectedTrendCrop(crop)}
                    className={cn(
                      "flex-1 px-6 py-3 rounded-[18px] text-base font-bold transition-all duration-300",
                      selectedTrendCrop === crop 
                        ? "bg-shamba-olive text-white shadow-lg scale-[1.05]" 
                        : "text-shamba-olive/40 hover:text-shamba-olive/60"
                    )}
                  >
                    {crop}
                  </button>
                ))}
              </div>

              <div className="shamba-card p-10 h-[450px] w-full">
                <h3 className="text-3xl font-serif italic text-shamba-olive mb-10">
                  {selectedTrendCrop} Price Trend (KES/kg)
                </h3>
                <ResponsiveContainer width="100%" height="80%">
                  <AreaChart data={HISTORICAL_PRICES[selectedTrendCrop]}>
                    <defs>
                      <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#5A5A40" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#5A5A40" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                    <XAxis 
                      dataKey="date" 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fill: 'var(--chart-text)', fontSize: 14, fontWeight: 500 }}
                      dy={15}
                    />
                    <YAxis 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fill: 'var(--chart-text)', fontSize: 14, fontWeight: 500 }}
                      dx={-15}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        borderRadius: '24px', 
                        border: 'none', 
                        boxShadow: '0 10px 40px rgba(0,0,0,0.15)',
                        backgroundColor: 'var(--color-shamba-white)',
                        fontFamily: 'Inter, sans-serif',
                        padding: '16px'
                      }}
                      itemStyle={{ color: 'var(--chart-text)', fontWeight: '800', fontSize: '16px' }}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="price" 
                      stroke="#5A5A40" 
                      strokeWidth={4}
                      fillOpacity={1} 
                      fill="url(#colorPrice)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-6">
                <div className="shamba-card p-8 text-center group hover:bg-shamba-olive transition-colors duration-500">
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-shamba-olive/40 group-hover:text-white/40 mb-2">Highest Price</p>
                  <p className="text-4xl font-serif text-shamba-olive group-hover:text-white transition-colors">
                    KES {Math.max(...HISTORICAL_PRICES[selectedTrendCrop].map(p => p.price))}
                  </p>
                </div>
                <div className="shamba-card p-8 text-center group hover:bg-shamba-olive transition-colors duration-500">
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-shamba-olive/40 group-hover:text-white/40 mb-2">Lowest Price</p>
                  <p className="text-4xl font-serif text-shamba-olive group-hover:text-white transition-colors">
                    KES {Math.min(...HISTORICAL_PRICES[selectedTrendCrop].map(p => p.price))}
                  </p>
                </div>
              </div>

              {/* Market Insights Section */}
              <div className="space-y-8">
                <div className="flex items-center justify-between px-4">
                  <h4 className="text-xs font-black uppercase tracking-[0.3em] text-shamba-olive/30">Market Insights</h4>
                  <div className="flex items-center gap-2 text-shamba-olive/40 text-xs font-bold uppercase tracking-wider">
                    <Info className="w-4 h-4" />
                    Actionable Advice
                  </div>
                </div>

                <div className={cn(
                  "shamba-card p-10 border-l-[12px] transition-all duration-500",
                  MARKET_INSIGHTS[selectedTrendCrop].action === 'sell' ? "border-emerald-500 bg-emerald-50/30" : "border-amber-500 bg-amber-50/30"
                )}>
                  <div className="flex flex-col md:flex-row gap-10 items-start md:items-center">
                    <div className="flex-1 space-y-4">
                      <div className="flex items-center gap-4">
                        <span className={cn(
                          "px-6 py-2 rounded-full text-sm font-black uppercase tracking-widest text-white shadow-sm",
                          MARKET_INSIGHTS[selectedTrendCrop].action === 'sell' ? "bg-emerald-500" : "bg-amber-500"
                        )}>
                          {MARKET_INSIGHTS[selectedTrendCrop].action === 'sell' ? 'Recommended: Sell' : 'Recommended: Wait'}
                        </span>
                        <div className="flex items-center gap-2 text-shamba-olive/60 font-bold text-sm">
                          {MARKET_INSIGHTS[selectedTrendCrop].trend === 'up' && <TrendingUp className="w-5 h-5 text-emerald-600" />}
                          {MARKET_INSIGHTS[selectedTrendCrop].trend === 'down' && <TrendingDown className="w-5 h-5 text-red-600" />}
                          {MARKET_INSIGHTS[selectedTrendCrop].trend === 'stable' && <Minus className="w-5 h-5 text-amber-600" />}
                          <span className="capitalize">{MARKET_INSIGHTS[selectedTrendCrop].trend} Trend</span>
                        </div>
                      </div>
                      <p className="text-2xl font-serif italic text-shamba-olive leading-relaxed">
                        "{MARKET_INSIGHTS[selectedTrendCrop].reasoning}"
                      </p>
                    </div>
                    <div className="w-full md:w-auto flex flex-row md:flex-col gap-4">
                      <div className="flex-1 p-6 bg-white/60 rounded-3xl text-center shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-shamba-olive/40 mb-1">Confidence</p>
                        <p className="text-2xl font-bold text-shamba-olive">85%</p>
                      </div>
                      <div className="flex-1 p-6 bg-white/60 rounded-3xl text-center shadow-sm">
                        <p className="text-[10px] font-black uppercase tracking-widest text-shamba-olive/40 mb-1">Risk Level</p>
                        <p className={cn(
                          "text-2xl font-bold",
                          MARKET_INSIGHTS[selectedTrendCrop].action === 'sell' ? "text-emerald-600" : "text-amber-600"
                        )}>
                          {MARKET_INSIGHTS[selectedTrendCrop].action === 'sell' ? 'Low' : 'Medium'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <h4 className="text-xs font-black uppercase tracking-[0.3em] text-shamba-olive/30 px-4">Simulate Alerts (Demo)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button 
                    onClick={() => simulateAlert('weather')}
                    className="p-6 shamba-card text-left hover:bg-shamba-olive group transition-all duration-500 flex items-center gap-6"
                  >
                    <div className="p-4 bg-amber-50 rounded-2xl group-hover:bg-white/10 transition-colors">
                      <AlertTriangle className="w-6 h-6 text-amber-600 group-hover:text-white" />
                    </div>
                    <div>
                      <span className="block text-lg font-bold text-shamba-olive group-hover:text-white transition-colors">Weather Alert</span>
                      <span className="text-sm text-shamba-olive/50 group-hover:text-white/60 transition-colors">Simulate storm warning</span>
                    </div>
                  </button>
                  <button 
                    onClick={() => simulateAlert('pest')}
                    className="p-6 shamba-card text-left hover:bg-shamba-olive group transition-all duration-500 flex items-center gap-6"
                  >
                    <div className="p-4 bg-red-50 rounded-2xl group-hover:bg-white/10 transition-colors">
                      <Bug className="w-6 h-6 text-red-600 group-hover:text-white" />
                    </div>
                    <div>
                      <span className="block text-lg font-bold text-shamba-olive group-hover:text-white transition-colors">Pest Alert</span>
                      <span className="text-sm text-shamba-olive/50 group-hover:text-white/60 transition-colors">Simulate outbreak alert</span>
                    </div>
                  </button>
                </div>
              </div>
            </motion.div>
          ) : activeTab === 'profile' ? (
            <motion.div 
              key="profile"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 pb-24"
            >
              <div className="space-y-4">
                <h2 className="text-5xl font-serif italic text-shamba-olive">Farmer Profile</h2>
                <p className="text-xl text-shamba-olive/50 font-light">Personalize your farming experience for better advice.</p>
              </div>

              <div className="grid gap-8">
                <div className="shamba-card p-10 space-y-10">
                  <div className="space-y-6">
                    <label className="block text-sm font-black uppercase tracking-[0.3em] text-shamba-olive/40">Farm Location</label>
                    <input 
                      type="text"
                      placeholder="e.g. Nakuru, Kenya"
                      className="shamba-input text-xl"
                      value={userProfile?.location || ''}
                      onChange={(e) => setUserProfile(prev => prev ? { ...prev, location: e.target.value } : { userId: user?.uid || '', location: e.target.value, crops: [], farmSize: 0, farmUnit: 'acres', updatedAt: Timestamp.now() })}
                    />
                  </div>

                  <div className="space-y-6">
                    <label className="block text-sm font-black uppercase tracking-[0.3em] text-shamba-olive/40">Typical Crops Grown</label>
                    <div className="flex flex-wrap gap-3">
                      {['Maize', 'Beans', 'Tomatoes', 'Sukuma Wiki', 'Potatoes', 'Coffee', 'Tea'].map(crop => (
                        <button
                          key={crop}
                          onClick={() => {
                            const currentCrops = userProfile?.crops || [];
                            const newCrops = currentCrops.includes(crop) 
                              ? currentCrops.filter(c => c !== crop)
                              : [...currentCrops, crop];
                            setUserProfile(prev => prev ? { ...prev, crops: newCrops } : { userId: user?.uid || '', location: '', crops: newCrops, farmSize: 0, farmUnit: 'acres', updatedAt: Timestamp.now() });
                          }}
                          className={cn(
                            "px-6 py-3 rounded-2xl text-lg font-bold transition-all duration-300",
                            userProfile?.crops?.includes(crop)
                              ? "bg-shamba-olive text-white shadow-lg"
                              : "bg-shamba-cream text-shamba-olive/40 hover:bg-shamba-olive/10"
                          )}
                        >
                          {crop}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <label className="block text-sm font-black uppercase tracking-[0.3em] text-shamba-olive/40">Farm Size</label>
                      <div className="flex bg-shamba-cream dark:bg-white/5 rounded-xl p-1 border border-shamba-olive/5">
                        {['acres', 'hectares'].map((unit) => (
                          <button
                            key={unit}
                            onClick={() => setUserProfile(prev => prev ? { ...prev, farmUnit: unit as 'acres' | 'hectares' } : { userId: user?.uid || '', location: '', crops: [], farmSize: 0, farmUnit: unit as 'acres' | 'hectares', updatedAt: Timestamp.now() })}
                            className={cn(
                              "px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all duration-300",
                              (userProfile?.farmUnit || 'acres') === unit
                                ? "bg-shamba-olive text-white shadow-sm"
                                : "text-shamba-olive/40 hover:text-shamba-olive/60"
                            )}
                          >
                            {unit}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input 
                      type="number"
                      placeholder={userProfile?.farmUnit === 'hectares' ? "e.g. 1.0" : "e.g. 2.5"}
                      className="shamba-input text-xl"
                      value={userProfile?.farmSize || ''}
                      onChange={(e) => setUserProfile(prev => prev ? { ...prev, farmSize: parseFloat(e.target.value) || 0 } : { userId: user?.uid || '', location: '', crops: [], farmSize: parseFloat(e.target.value) || 0, farmUnit: 'acres', updatedAt: Timestamp.now() })}
                    />
                  </div>

                  <button 
                    onClick={() => userProfile && saveProfile(userProfile)}
                    disabled={isSavingProfile}
                    className="shamba-button w-full py-6 text-xl shadow-2xl shadow-shamba-olive/20"
                  >
                    {isSavingProfile ? <Loader2 className="w-6 h-6 animate-spin" /> : "Save Profile Settings"}
                  </button>
                </div>

                {userProfile?.crops.length ? (
                  <div className="shamba-card p-10 space-y-8">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <h4 className="text-xl font-bold text-shamba-olive">Farm Visualization</h4>
                        <p className="text-sm text-shamba-olive/40">AI-generated view of your farm based on your profile.</p>
                      </div>
                      <button 
                        onClick={generateFarmVisualization}
                        disabled={isGeneratingImage === 'farm'}
                        className="p-4 bg-shamba-cream rounded-2xl text-shamba-olive hover:bg-shamba-olive hover:text-white transition-all duration-500 shadow-sm"
                      >
                        {isGeneratingImage === 'farm' ? (
                          <Loader2 className="w-6 h-6 animate-spin" />
                        ) : (
                          <ImageIcon className="w-6 h-6" />
                        )}
                      </button>
                    </div>

                    {farmImage ? (
                      <div className="aspect-video w-full rounded-[32px] overflow-hidden border-8 border-shamba-white shadow-2xl relative group">
                        <img src={farmImage} alt="Farm Visualization" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 flex items-end p-8">
                          <p className="text-white text-lg font-serif italic">
                            A visualization of your {userProfile.farmSize} {userProfile.farmUnit} farm in {userProfile.location}.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="aspect-video w-full rounded-[32px] bg-shamba-olive/5 border-2 border-dashed border-shamba-olive/10 flex flex-col items-center justify-center gap-4 text-shamba-olive/20">
                        <ImageIcon className="w-16 h-16" />
                        <p className="text-lg font-light">Click the icon to visualize your farm</p>
                      </div>
                    )}
                  </div>
                ) : null}

                <div className="bg-shamba-olive/5 p-8 rounded-[40px] border border-shamba-olive/10 flex items-start gap-6">
                  <div className="p-4 bg-shamba-white rounded-2xl text-shamba-olive shadow-sm">
                    <Info className="w-6 h-6" />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-xl font-bold text-shamba-olive">Why this matters?</h4>
                    <p className="text-lg text-shamba-olive/60 leading-relaxed">
                      By knowing your location and crops, ShambaSmart can provide specific weather warnings for your area and pest alerts relevant to what you grow.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : activeTab === 'offline' ? (
            <motion.div 
              key="offline"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-16 pb-24"
            >
              <div className="p-8 bg-shamba-olive/5 rounded-[40px] border border-shamba-olive/10">
                <div className="flex flex-col md:flex-row gap-8 items-start md:items-center justify-between">
                  <div className="flex gap-6">
                    <div className="p-4 bg-shamba-white rounded-2xl shadow-sm shrink-0">
                      <Info className="w-8 h-8 text-shamba-olive" />
                    </div>
                    <p className="text-xl text-shamba-olive/80 leading-relaxed font-light">
                      Quick advice for common problems in East Africa. These solutions are practical and use locally available materials.
                    </p>
                  </div>
                  {!apiKeySelected && (
                    <button 
                      onClick={handleOpenSelectKey}
                      className="px-6 py-3 bg-amber-500 text-white rounded-2xl font-bold shadow-lg shadow-amber-500/20 hover:bg-amber-600 transition-all shrink-0 flex items-center gap-2"
                    >
                      <Video className="w-5 h-5" />
                      Enable Video Tutorials
                    </button>
                  )}
                  <button 
                    onClick={() => {
                      CROP_ADVICE.forEach(cat => {
                        cat.problems.forEach(prob => {
                          toggleDownload({
                            id: `${cat.name}-${prob.title}-advice`,
                            type: 'advice',
                            crop: cat.name,
                            title: prob.title,
                            content: JSON.stringify(prob)
                          });
                        });
                      });
                    }}
                    className="px-6 py-3 bg-shamba-olive text-white rounded-2xl font-bold shadow-lg shadow-shamba-olive/20 hover:bg-shamba-olive-dark transition-all shrink-0 flex items-center gap-2"
                  >
                    <Download className="w-5 h-5" />
                    Download All Advice
                  </button>
                </div>
              </div>

              {CROP_ADVICE.map((category, i) => (
                <div key={i} className="space-y-8">
                  <div className="flex items-center gap-6 px-4">
                    <div className="p-4 bg-shamba-white rounded-[24px] shadow-md border border-shamba-olive/5 rotate-3">
                      {category.icon}
                    </div>
                    <h3 className="text-4xl font-serif italic text-shamba-olive">{category.name}</h3>
                  </div>
                  
                  <div className="grid gap-6">
                    {category.problems.map((problem, j) => (
                      <div key={j} className="shamba-card p-10 space-y-8 group hover:border-shamba-olive/20 transition-all">
                        <div className="flex items-center gap-4">
                          <div className="w-2 h-2 bg-shamba-olive rounded-full" />
                          <h4 className="text-2xl font-bold text-shamba-olive">{problem.title}</h4>
                        </div>
                        
                        <div className="grid gap-8">
                          <div className="p-6 bg-shamba-cream/30 rounded-3xl border border-shamba-olive/5">
                            <p className="text-xs font-black uppercase tracking-[0.2em] text-shamba-olive/40 mb-3">Likely Cause</p>
                            <p className="text-lg text-shamba-olive-dark leading-relaxed">{problem.cause}</p>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                            <div className="space-y-3">
                              <p className="text-xs font-black uppercase tracking-[0.2em] text-shamba-olive/40">Simple Treatment</p>
                              <p className="text-lg text-shamba-olive-dark leading-relaxed">{problem.treatment}</p>
                            </div>
                            <div className="space-y-3">
                              <p className="text-xs font-black uppercase tracking-[0.2em] text-shamba-olive/40">Prevention</p>
                              <p className="text-lg text-shamba-olive-dark leading-relaxed">{problem.prevention}</p>
                            </div>
                          </div>

                          {/* Video Tutorial Section */}
                          <div className="pt-8 border-t border-shamba-olive/5 flex flex-col sm:flex-row gap-8 items-start sm:items-center">
                            <div className="flex flex-col gap-3 shrink-0">
                              <button 
                                onClick={() => generateVideoTutorial(category.name, problem.title)}
                                disabled={isGeneratingVideo === `${category.name}-${problem.title}`}
                                className="flex items-center justify-center gap-3 px-8 py-4 bg-shamba-olive text-white rounded-2xl font-bold hover:bg-shamba-olive-dark transition-all shadow-lg shadow-shamba-olive/20"
                              >
                                {isGeneratingVideo === `${category.name}-${problem.title}` ? (
                                  <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                  <Video className="w-5 h-5" />
                                )}
                                {videoTutorials[`${category.name}-${problem.title}`] ? "Regenerate Video" : "Watch Video Tutorial"}
                              </button>

                              <div className="flex gap-2">
                                <button 
                                  onClick={() => toggleDownload({
                                    id: `${category.name}-${problem.title}-advice`,
                                    type: 'advice',
                                    crop: category.name,
                                    title: problem.title,
                                    content: JSON.stringify(problem)
                                  })}
                                  className={cn(
                                    "flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                                    downloads[`${category.name}-${problem.title}-advice`] 
                                      ? "bg-emerald-500 text-white" 
                                      : "bg-shamba-cream text-shamba-olive/60 hover:bg-shamba-olive/10"
                                  )}
                                >
                                  {downloadProgress[`${category.name}-${problem.title}-advice`] !== undefined ? (
                                    <span className="flex items-center gap-2">
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                      {downloadProgress[`${category.name}-${problem.title}-advice`]}%
                                    </span>
                                  ) : downloads[`${category.name}-${problem.title}-advice`] ? (
                                    <><CheckCircle className="w-3 h-3" /> Offline</>
                                  ) : (
                                    <><Download className="w-3 h-3" /> Save Advice</>
                                  )}
                                </button>

                                {videoTutorials[`${category.name}-${problem.title}`] && (
                                  <button 
                                    onClick={() => toggleDownload({
                                      id: `${category.name}-${problem.title}-video`,
                                      type: 'video',
                                      crop: category.name,
                                      title: `${problem.title} Video`,
                                      content: videoTutorials[`${category.name}-${problem.title}`]
                                    })}
                                    className={cn(
                                      "flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                                      downloads[`${category.name}-${problem.title}-video`] 
                                        ? "bg-emerald-500 text-white" 
                                        : "bg-shamba-cream text-shamba-olive/60 hover:bg-shamba-olive/10"
                                    )}
                                  >
                                    {downloadProgress[`${category.name}-${problem.title}-video`] !== undefined ? (
                                      <span className="flex items-center gap-2">
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                        {downloadProgress[`${category.name}-${problem.title}-video`]}%
                                      </span>
                                    ) : downloads[`${category.name}-${problem.title}-video`] ? (
                                      <><CheckCircle className="w-3 h-3" /> Offline</>
                                    ) : (
                                      <><Download className="w-3 h-3" /> Save Video</>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                            
                            {videoTutorials[`${category.name}-${problem.title}`] ? (
                              <div className="aspect-video w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border-4 border-shamba-white">
                                <video 
                                  src={videoTutorials[`${category.name}-${problem.title}`]} 
                                  controls 
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            ) : (
                              <p className="text-sm text-shamba-olive/40 italic">
                                Generate a short AI video tutorial on how to identify and treat {problem.title}.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </motion.div>
          ) : activeTab === 'downloads' ? (
            <motion.div 
              key="downloads"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-12 pb-24"
            >
              <div className="space-y-4">
                <h2 className="text-5xl font-serif italic text-shamba-olive">Offline Library</h2>
                <p className="text-xl text-shamba-olive/50 font-light">Access your saved advice and tutorials without internet.</p>
              </div>

              <div className="flex flex-col sm:flex-row gap-4">
                <div className="flex-1 relative group">
                  <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-5 h-5 text-shamba-olive/20 group-focus-within:text-shamba-olive transition-colors" />
                  <input 
                    type="text"
                    placeholder="Search downloads..."
                    value={downloadSearch}
                    onChange={(e) => setDownloadSearch(e.target.value)}
                    className="shamba-input pl-16 py-5 text-lg"
                  />
                  {downloadSearch && (
                    <button 
                      onClick={() => setDownloadSearch('')}
                      className="absolute right-6 top-1/2 -translate-y-1/2 p-2 hover:bg-shamba-olive/5 rounded-full text-shamba-olive/40"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>

              {Object.keys(downloads).length === 0 ? (
                <div className="text-center py-24 space-y-6 bg-shamba-olive/5 rounded-[40px] border border-shamba-olive/10">
                  <div className="w-24 h-24 bg-shamba-white rounded-[40px] flex items-center justify-center mx-auto shadow-sm">
                    <Download className="w-12 h-12 text-shamba-olive/20" />
                  </div>
                  <div className="space-y-2">
                    <p className="text-2xl font-bold text-shamba-olive">Your library is empty</p>
                    <p className="text-lg text-shamba-olive/40 font-light">Save advice or videos from the Advice tab for offline access.</p>
                  </div>
                </div>
              ) : (
                <div className="grid gap-8">
                  {Object.values(downloads)
                    .filter(item => 
                      item.title.toLowerCase().includes(downloadSearch.toLowerCase()) ||
                      item.crop.toLowerCase().includes(downloadSearch.toLowerCase())
                    )
                    .map((item) => (
                    <div key={item.id} className="shamba-card p-10 space-y-8 group hover:border-shamba-olive/20 transition-all">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-6">
                          <div className="p-4 bg-shamba-cream rounded-2xl text-shamba-olive">
                            {item.type === 'video' ? <Video className="w-6 h-6" /> : <Info className="w-6 h-6" />}
                          </div>
                          <div>
                            <div className="flex items-center gap-3 mb-1">
                              <span className="text-[10px] font-black uppercase tracking-widest text-shamba-olive/40 bg-shamba-cream px-3 py-1 rounded-full">
                                {item.crop}
                              </span>
                              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full flex items-center gap-1">
                                <CheckCircle className="w-3 h-3" /> Offline
                              </span>
                            </div>
                            <h4 className="text-2xl font-bold text-shamba-olive">{item.title}</h4>
                          </div>
                        </div>
                        <button 
                          onClick={() => toggleDownload(item)}
                          className="p-4 text-red-500/40 hover:text-red-500 hover:bg-red-50 rounded-2xl transition-all"
                          title="Remove from Offline Library"
                        >
                          <Trash2 className="w-6 h-6" />
                        </button>
                      </div>

                      {item.type === 'video' ? (
                        <div className="aspect-video w-full rounded-3xl overflow-hidden shadow-2xl border-4 border-shamba-white">
                          <video src={item.content} controls className="w-full h-full object-cover" />
                        </div>
                      ) : (
                        <div className="grid gap-8">
                          {(() => {
                            const problem = JSON.parse(item.content);
                            return (
                              <>
                                <div className="p-6 bg-shamba-cream/30 rounded-3xl border border-shamba-olive/5">
                                  <p className="text-xs font-black uppercase tracking-[0.2em] text-shamba-olive/40 mb-3">Likely Cause</p>
                                  <p className="text-lg text-shamba-olive-dark leading-relaxed">{problem.cause}</p>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                                  <div className="space-y-3">
                                    <p className="text-xs font-black uppercase tracking-[0.2em] text-shamba-olive/40">Simple Treatment</p>
                                    <p className="text-lg text-shamba-olive-dark leading-relaxed">{problem.treatment}</p>
                                  </div>
                                  <div className="space-y-3">
                                    <p className="text-xs font-black uppercase tracking-[0.2em] text-shamba-olive/40">Prevention</p>
                                    <p className="text-lg text-shamba-olive-dark leading-relaxed">{problem.prevention}</p>
                                  </div>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      )}
                      
                      <div className="pt-8 border-t border-shamba-olive/5 flex items-center justify-between text-[11px] font-black uppercase tracking-widest text-shamba-olive/30">
                        <span>Saved on {new Date(item.downloadedAt).toLocaleDateString()}</span>
                        <span>{item.type === 'video' ? 'High Quality Video' : 'Text Guide'}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </main>

      {/* Input Area */}
      {activeTab === 'chat' && (
        <footer className="p-8 bg-shamba-white border-t border-shamba-olive/5 shrink-0">
          <div className="max-w-3xl mx-auto space-y-6">
            <AnimatePresence>
              {selectedImage && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.9, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 10 }}
                  className="relative inline-block"
                >
                  <img 
                    src={selectedImage} 
                    alt="Preview" 
                    className="w-28 h-28 object-cover rounded-[32px] border-4 border-shamba-cream shadow-xl" 
                  />
                  <button 
                    onClick={() => setSelectedImage(null)}
                    className="absolute -top-2 -right-2 bg-red-500 text-white p-2 rounded-full shadow-lg hover:bg-red-600 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex items-end gap-4">
              <div className="flex-1 relative group">
                <textarea 
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleSendMessage())}
                  placeholder="Ask ShambaSmart..."
                  className="shamba-input pr-16 min-h-[72px] max-h-40 resize-none custom-scrollbar py-5"
                  rows={1}
                />
                <div className="absolute right-4 bottom-4 flex items-center gap-2">
                  <button 
                    onClick={toggleListening}
                    className={cn(
                      "p-2.5 rounded-2xl transition-all duration-300",
                      isListening 
                        ? "bg-red-50 text-red-600 animate-pulse" 
                        : "text-shamba-olive/20 hover:text-shamba-olive/50"
                    )}
                    title={isListening ? "Listening..." : "Voice Input"}
                  >
                    {isListening ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
                  </button>
                </div>
              </div>
              
              <div className="flex items-center gap-3">
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  className="p-5 bg-shamba-cream text-shamba-olive rounded-[24px] hover:bg-shamba-olive hover:text-white transition-all duration-500 shadow-sm"
                  title="Upload Photo"
                >
                  <Camera className="w-7 h-7" />
                </button>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleImageUpload} 
                  accept="image/*" 
                  className="hidden" 
                />
                <button 
                  onClick={handleSendMessage}
                  disabled={isAnalyzing || (!inputText.trim() && !selectedImage)}
                  className="shamba-button h-[72px] w-[72px] p-0 shadow-xl shadow-shamba-olive/20"
                >
                  {isAnalyzing ? <Loader2 className="w-7 h-7 animate-spin" /> : <Send className="w-7 h-7" />}
                </button>
              </div>
            </div>
            <p className="text-center text-[10px] uppercase tracking-[0.3em] text-shamba-olive/20 font-black">
              Empowering East African Farmers
            </p>
          </div>
        </footer>
      )}
    </div>
  );
}
