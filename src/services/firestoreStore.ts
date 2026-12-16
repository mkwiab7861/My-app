import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PRODUCTS,
  DEFAULT_STORE_SETTINGS,
} from '../data/defaultStore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentSettings,
  Product,
  StoreSettings,
  UserProfile,
} from '../types/store';

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

export function subscribePublicStore(
  onSettings: (settings: StoreSettings, exists: boolean) => void,
  onPayments: (payments: PaymentSettings, exists: boolean) => void,
  onProducts: (products: Product[]) => void,
  onSyncError: (err: Error) => void
): () => void {
  const unsubSettings = onSnapshot(
    doc(db, 'store', 'settings'),
    (snap) => {
      if (!snap.exists()) {
        onSettings(DEFAULT_STORE_SETTINGS, false);
        return;
      }
      const d = snap.data();
      onSettings(
        {
          storeName: String(d.storeName || DEFAULT_STORE_SETTINGS.storeName),
          avatarUrl: String(d.avatarUrl ?? DEFAULT_STORE_SETTINGS.avatarUrl),
          liveOfferEnabled: Boolean(d.liveOfferEnabled),
          liveOfferText: String(d.liveOfferText ?? ''),
          supportPhone: String(
            d.supportPhone ?? DEFAULT_STORE_SETTINGS.supportPhone
          ),
          supportTelegram: String(
            d.supportTelegram ?? DEFAULT_STORE_SETTINGS.supportTelegram
          ),
          supportTelegramSupport: String(
            d.supportTelegramSupport ??
              DEFAULT_STORE_SETTINGS.supportTelegramSupport
          ),
          adminPasscode: DEFAULT_STORE_SETTINGS.adminPasscode,
        },
        true
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'store/settings');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );

  const unsubPayments = onSnapshot(
    doc(db, 'store', 'payments'),
    (snap) => {
      if (!snap.exists()) {
        onPayments(DEFAULT_PAYMENT_SETTINGS, false);
        return;
      }
      const d = snap.data();
      onPayments(
        {
          nayapayTitle: String(
            d.nayapayTitle ||
              d.jazzCashTitle ||
              DEFAULT_PAYMENT_SETTINGS.nayapayTitle
          ),
          nayapayNumber: String(
            d.nayapayNumber ||
              d.jazzCashNumber ||
              DEFAULT_PAYMENT_SETTINGS.nayapayNumber
          ),
          nayapayQrUrl: String(d.nayapayQrUrl ?? ''),
          usdtAddress: String(
            d.usdtAddress || DEFAULT_PAYMENT_SETTINGS.usdtAddress
          ),
          usdtNetwork: String(
            d.usdtNetwork || DEFAULT_PAYMENT_SETTINGS.usdtNetwork
          ),
          usdtQrUrl: String(d.usdtQrUrl ?? ''),
        },
        true
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'store/payments');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );

  const productsQuery = query(collection(db, 'products'), limit(50));
  const unsubProducts = onSnapshot(
    productsQuery,
    (snapshot) => {
      const list: Product[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          brandPrefix: String(d.brandPrefix || 'AWE'),
          format: d.format || 'HTML',
          fileSize: String(d.fileSize || ''),
          fileName: String(d.fileName || ''),
          title: String(d.title || ''),
          subtitle: String(d.subtitle || ''),
          description: String(d.description || ''),
          isFree: Boolean(d.isFree),
          pricePkr: Number(d.pricePkr || 0),
          originalPricePkr:
            typeof d.originalPricePkr === 'number'
              ? d.originalPricePkr
              : undefined,
          priceUsdt: Number(d.priceUsdt || 0),
          discountBadge: d.discountBadge ? String(d.discountBadge) : undefined,
          offerTag: d.offerTag ? String(d.offerTag) : undefined,
          deliveryNote: String(d.deliveryNote || 'Direct Verified'),
          noteBox: d.noteBox ? String(d.noteBox) : undefined,
          bonusNote: d.bonusNote ? String(d.bonusNote) : undefined,
          previewImage: String(d.previewImage || ''),
          thumbnails: Array.isArray(d.thumbnails)
            ? d.thumbnails.map(String)
            : [String(d.previewImage || '')],
          downloadUrl: Boolean(d.isFree)
            ? String(d.freeDownloadUrl || '')
            : '',
          createdAt: timestampToIso(d.createdAt),
        };
      });
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      onProducts(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'products');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );

  return () => {
    unsubSettings();
    unsubPayments();
    unsubProducts();
  };
}

export function subscribeOrders(
  uid: string,
  isAdminUser: boolean,
  onOrders: (orders: Order[]) => void,
  onSyncError: (err: Error) => void
): () => void {
  const ordersQuery = isAdminUser
    ? query(collection(db, 'orders'), limit(100))
    : query(collection(db, 'orders'), where('userId', '==', uid), limit(50));

  return onSnapshot(
    ordersQuery,
    (snapshot) => {
      const list: Order[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id || docSnap.id),
          userId: String(d.userId || ''),
          buyerName: String(d.buyerName || ''),
          buyerContact: String(d.buyerContact || ''),
          paymentMethod: d.paymentMethod as PaymentMethod,
          amountPaid: String(d.amountPaid || ''),
          transactionId: String(d.transactionId || ''),
          totalPkr: Number(d.totalPkr || 0),
          totalUsdt: Number(d.totalUsdt || 0),
          items: Array.isArray(d.items) ? (d.items as OrderItem[]) : [],
          status: d.status as OrderStatus,
          createdAt: timestampToIso(d.createdAt),
        };
      });
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      onOrders(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'orders');
      } catch (e) {
        onSyncError(e as Error);
      }
    }
  );
}

export async function fetchAdminDeliverables(): Promise<
  Record<string, string>
> {
  const path = 'product_deliverables';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    const map: Record<string, string> = {};
    snap.docs.forEach((d) => {
      const data = d.data();
      map[String(data.productId || d.id)] = String(data.downloadUrl || '');
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncOrCreateUserProfile(
  fbUser: FirebaseUser
): Promise<UserProfile> {
  const path = `users/${fbUser.uid}`;
  try {
    await fbUser.getIdToken();
    const ref = doc(db, 'users', fbUser.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        id: String(d.uid || fbUser.uid),
        name: String(d.name || fbUser.displayName || 'Customer'),
        contact: String(d.contact || fbUser.email || ''),
        email: String(d.email || fbUser.email || ''),
        authProvider: 'google',
        signedInAt: timestampToIso(d.createdAt),
      };
    }

    const name = clampStr(fbUser.displayName || 'Customer', 100) || 'Customer';
    const email = clampStr(fbUser.email || '', 160);
    const contact = clampStr(email || name, 120);

    await setDoc(ref, {
      uid: fbUser.uid,
      name,
      contact,
      email,
      authProvider: 'google',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: fbUser.uid,
      name,
      contact,
      email,
      authProvider: 'google',
      signedInAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileInFirestore(
  uid: string,
  name: string,
  contact: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      name: clampStr(name, 100),
      contact: clampStr(contact, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveStoreSettingsToFirestore(
  settings: StoreSettings
): Promise<void> {
  const path = 'store/settings';
  try {
    await setDoc(doc(db, 'store', 'settings'), {
      storeName:
        clampStr(settings.storeName, 100) || DEFAULT_STORE_SETTINGS.storeName,
      avatarUrl: clampStr(settings.avatarUrl, 500),
      liveOfferEnabled: Boolean(settings.liveOfferEnabled),
      liveOfferText: clampStr(settings.liveOfferText, 300),
      supportPhone: clampStr(settings.supportPhone, 40),
      supportTelegram: clampStr(settings.supportTelegram, 60),
      supportTelegramSupport: clampStr(settings.supportTelegramSupport, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function savePaymentSettingsToFirestore(
  payments: PaymentSettings
): Promise<void> {
  const path = 'store/payments';
  try {
    await setDoc(doc(db, 'store', 'payments'), {
      nayapayTitle: clampStr(payments.nayapayTitle, 100),
      nayapayNumber: clampStr(payments.nayapayNumber, 40),
      nayapayQrUrl: clampStr(payments.nayapayQrUrl, 120000),
      usdtAddress: clampStr(payments.usdtAddress, 160),
      usdtNetwork: clampStr(payments.usdtNetwork, 60),
      usdtQrUrl: clampStr(payments.usdtQrUrl, 120000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProductToFirestore(
  product: Product,
  isNew: boolean
): Promise<void> {
  const path = `products/${product.id}`;
  try {
    const batch = writeBatch(db);
    const prodRef = doc(db, 'products', product.id);
    const delivRef = doc(db, 'product_deliverables', product.id);

    const existingSnap = isNew ? null : await getDoc(prodRef);
    const createdAtVal =
      existingSnap && existingSnap.exists()
        ? existingSnap.data().createdAt
        : serverTimestamp();

    const thumbs = (product.thumbnails || [product.previewImage])
      .map((t) => clampStr(t, 80000))
      .filter(Boolean)
      .slice(0, 3);
    if (thumbs.length === 0) {
      thumbs.push(clampStr(product.previewImage, 80000) || '');
    }

    const payload: Record<string, unknown> = {
      id: clampStr(product.id, 128),
      brandPrefix: clampStr(product.brandPrefix, 20) || 'AWE',
      format: product.format,
      fileSize: clampStr(product.fileSize, 40),
      fileName: clampStr(product.fileName, 120),
      title: clampStr(product.title, 140),
      subtitle: clampStr(product.subtitle, 240),
      description: clampStr(product.description, 2000),
      isFree: Boolean(product.isFree),
      pricePkr: product.isFree ? 0 : Math.max(0, Number(product.pricePkr) || 0),
      priceUsdt: product.isFree
        ? 0
        : Math.max(0, Number(product.priceUsdt) || 0),
      deliveryNote: clampStr(product.deliveryNote, 60) || 'Direct Verified',
      previewImage: clampStr(product.previewImage, 80000),
      thumbnails: thumbs,
      freeDownloadUrl: product.isFree
        ? clampStr(product.downloadUrl, 1000)
        : '',
      createdAt: createdAtVal,
      updatedAt: serverTimestamp(),
    };

    if (!product.isFree && product.originalPricePkr) {
      payload.originalPricePkr = Math.max(0, Number(product.originalPricePkr));
    }
    if (product.discountBadge) {
      payload.discountBadge = clampStr(product.discountBadge, 40);
    }
    if (product.offerTag) {
      payload.offerTag = clampStr(product.offerTag, 60);
    }
    if (product.noteBox) {
      payload.noteBox = clampStr(product.noteBox, 500);
    }
    if (product.bonusNote) {
      payload.bonusNote = clampStr(product.bonusNote, 500);
    }

    batch.set(prodRef, payload);
    batch.set(delivRef, {
      productId: clampStr(product.id, 128),
      downloadUrl: clampStr(product.downloadUrl, 1000),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProductFromFirestore(
  productId: string
): Promise<void> {
  const path = `products/${productId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'products', productId));
    batch.delete(doc(db, 'product_deliverables', productId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllProductsFromFirestore(
  storeSettings?: StoreSettings,
  paymentSettings?: PaymentSettings
): Promise<void> {
  const path = 'products';
  try {
    const [prodSnap, delivSnap] = await Promise.all([
      getDocs(query(collection(db, 'products'), limit(100))),
      getDocs(query(collection(db, 'product_deliverables'), limit(100))),
    ]);

    const batch = writeBatch(db);
    prodSnap.docs.forEach((d) => batch.delete(d.ref));
    delivSnap.docs.forEach((d) => batch.delete(d.ref));

    // Ensure store docs exist so starter preview products never auto-repopulate
    if (storeSettings) {
      batch.set(doc(db, 'store', 'settings'), {
        storeName:
          clampStr(storeSettings.storeName, 100) ||
          DEFAULT_STORE_SETTINGS.storeName,
        avatarUrl: clampStr(storeSettings.avatarUrl, 500),
        liveOfferEnabled: Boolean(storeSettings.liveOfferEnabled),
        liveOfferText: clampStr(storeSettings.liveOfferText, 300),
        supportPhone: clampStr(storeSettings.supportPhone, 40),
        supportTelegram: clampStr(storeSettings.supportTelegram, 60),
        supportTelegramSupport: clampStr(
          storeSettings.supportTelegramSupport,
          60
        ),
        updatedAt: serverTimestamp(),
      });
    }
    if (paymentSettings) {
      batch.set(doc(db, 'store', 'payments'), {
        nayapayTitle: clampStr(paymentSettings.nayapayTitle, 100),
        nayapayNumber: clampStr(paymentSettings.nayapayNumber, 40),
        nayapayQrUrl: clampStr(paymentSettings.nayapayQrUrl, 120000),
        usdtAddress: clampStr(paymentSettings.usdtAddress, 160),
        usdtNetwork: clampStr(paymentSettings.usdtNetwork, 60),
        usdtQrUrl: clampStr(paymentSettings.usdtQrUrl, 120000),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createOrderInFirestore(
  uid: string,
  payload: {
    buyerName: string;
    buyerContact: string;
    paymentMethod: PaymentMethod;
    amountPaid: string;
    transactionId: string;
    totalPkr: number;
    totalUsdt: number;
    items: OrderItem[];
  }
): Promise<string> {
  const orderId = `ORD-${Math.floor(100000 + Math.random() * 900000)}`;
  const path = `orders/${orderId}`;
  try {
    // Strip any downloadUrl on create; admin injects real URL on approval
    const sanitizedItems = payload.items.slice(0, 20).map((item) => ({
      productId: clampStr(item.productId, 128),
      title: clampStr(item.title, 140),
      fileName: clampStr(item.fileName, 120),
      format: item.format,
      fileSize: clampStr(item.fileSize, 40),
      pricePkr: Math.max(0, Number(item.pricePkr) || 0),
      priceUsdt: Math.max(0, Number(item.priceUsdt) || 0),
      quantity: Math.max(1, Number(item.quantity) || 1),
      downloadUrl: '',
    }));

    await setDoc(doc(db, 'orders', orderId), {
      id: orderId,
      userId: uid,
      buyerName: clampStr(payload.buyerName, 100),
      buyerContact: clampStr(payload.buyerContact, 120),
      paymentMethod: payload.paymentMethod,
      amountPaid: clampStr(payload.amountPaid, 60),
      transactionId: clampStr(payload.transactionId, 120),
      totalPkr: Math.max(0, Number(payload.totalPkr) || 0),
      totalUsdt: Math.max(0, Number(payload.totalUsdt) || 0),
      items: sanitizedItems,
      status: 'Pending Verification',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderStatusInFirestore(
  order: Order,
  nextStatus: OrderStatus,
  deliverablesMap: Record<string, string>
): Promise<void> {
  const path = `orders/${order.id}`;
  try {
    const nextItems = await Promise.all(
      order.items.map(async (item) => {
        if (nextStatus === 'Pending Verification') {
          return { ...item, downloadUrl: '' };
        }
        let url = deliverablesMap[item.productId] || item.downloadUrl || '';
        if (!url) {
          const delivSnap = await getDoc(
            doc(db, 'product_deliverables', item.productId)
          );
          if (delivSnap.exists()) {
            url = String(delivSnap.data().downloadUrl || '');
          }
        }
        return { ...item, downloadUrl: url };
      })
    );

    await updateDoc(doc(db, 'orders', order.id), {
      status: nextStatus,
      items: nextItems,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOrderFromFirestore(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    const { deleteDoc } = await import('firebase/firestore');
    await deleteDoc(doc(db, 'orders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDefaultStoreToFirestore(
  storeSettings: StoreSettings,
  paymentSettings: PaymentSettings,
  productsToSeed: Product[] = DEFAULT_PRODUCTS,
  replaceExistingProducts = false
): Promise<void> {
  const path = 'store/settings';
  try {
    const batch = writeBatch(db);

    if (replaceExistingProducts) {
      const [prodSnap, delivSnap] = await Promise.all([
        getDocs(query(collection(db, 'products'), limit(100))),
        getDocs(query(collection(db, 'product_deliverables'), limit(100))),
      ]);
      const nextIds = new Set(productsToSeed.slice(0, 25).map((p) => p.id));
      prodSnap.docs.forEach((d) => {
        if (!nextIds.has(d.id)) batch.delete(d.ref);
      });
      delivSnap.docs.forEach((d) => {
        if (!nextIds.has(d.id)) batch.delete(d.ref);
      });
    }

    batch.set(doc(db, 'store', 'settings'), {
      storeName:
        clampStr(storeSettings.storeName, 100) ||
        DEFAULT_STORE_SETTINGS.storeName,
      avatarUrl: clampStr(storeSettings.avatarUrl, 500),
      liveOfferEnabled: Boolean(storeSettings.liveOfferEnabled),
      liveOfferText: clampStr(storeSettings.liveOfferText, 300),
      supportPhone: clampStr(storeSettings.supportPhone, 40),
      supportTelegram: clampStr(storeSettings.supportTelegram, 60),
      supportTelegramSupport: clampStr(
        storeSettings.supportTelegramSupport,
        60
      ),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'store', 'payments'), {
      nayapayTitle: clampStr(paymentSettings.nayapayTitle, 100),
      nayapayNumber: clampStr(paymentSettings.nayapayNumber, 40),
      nayapayQrUrl: clampStr(paymentSettings.nayapayQrUrl, 120000),
      usdtAddress: clampStr(paymentSettings.usdtAddress, 160),
      usdtNetwork: clampStr(paymentSettings.usdtNetwork, 60),
      usdtQrUrl: clampStr(paymentSettings.usdtQrUrl, 120000),
      updatedAt: serverTimestamp(),
    });

    for (const product of productsToSeed.slice(0, 25)) {
      const thumbs = (product.thumbnails || [product.previewImage])
        .map((t) => clampStr(t, 80000))
        .filter(Boolean)
        .slice(0, 3);
      if (thumbs.length === 0) thumbs.push(clampStr(product.previewImage, 80000));

      const docData: Record<string, unknown> = {
        id: clampStr(product.id, 128),
        brandPrefix: clampStr(product.brandPrefix, 20) || 'AWE',
        format: product.format,
        fileSize: clampStr(product.fileSize, 40),
        fileName: clampStr(product.fileName, 120),
        title: clampStr(product.title, 140),
        subtitle: clampStr(product.subtitle, 240),
        description: clampStr(product.description, 2000),
        isFree: Boolean(product.isFree),
        pricePkr: product.isFree ? 0 : Math.max(0, Number(product.pricePkr) || 0),
        priceUsdt: product.isFree
          ? 0
          : Math.max(0, Number(product.priceUsdt) || 0),
        deliveryNote: clampStr(product.deliveryNote, 60) || 'Direct Verified',
        previewImage: clampStr(product.previewImage, 80000),
        thumbnails: thumbs,
        freeDownloadUrl: product.isFree
          ? clampStr(product.downloadUrl, 1000)
          : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (!product.isFree && product.originalPricePkr) {
        docData.originalPricePkr = Number(product.originalPricePkr);
      }
      if (product.discountBadge) {
        docData.discountBadge = clampStr(product.discountBadge, 40);
      }
      if (product.offerTag) {
        docData.offerTag = clampStr(product.offerTag, 60);
      }
      if (product.noteBox) {
        docData.noteBox = clampStr(product.noteBox, 500);
      }
      if (product.bonusNote) {
        docData.bonusNote = clampStr(product.bonusNote, 500);
      }

      batch.set(doc(db, 'products', product.id), docData);
      batch.set(doc(db, 'product_deliverables', product.id), {
        productId: product.id,
        downloadUrl: clampStr(product.downloadUrl, 1000),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
