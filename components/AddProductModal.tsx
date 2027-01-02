import React, { useState, useEffect, useRef } from 'react';
import { Product } from '../types';
import { CATEGORIES, NIGERIA_STATES } from '../constants';
import { compressImage } from '../utils/imageUtils';

interface AddProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddProduct: (productData: Omit<Product, 'id' | 'sellerId' | 'date'>) => void;
  onUpdateProduct: (productData: Product) => void;
  productToEdit: Product | null;
  /** Data decoded from a shared `?import=` URL, used to pre-fill a new ad. */
  initialData?: {
    title?: string;
    price?: number | string;
    description?: string;
    images?: string[];
    image?: string;
    category?: string;
  } | null;
}


// ── Category-specific spec templates ─────────────────────────────────────────
interface SpecChips {
  condition?: string[];
  ram?: string[];
  storage?: string[];
  brand?: string[];
  extra?: { label: string; values: string[] }[];
}

const CATEGORY_TEMPLATES: Record<string, { template: string; chips: SpecChips }> = {
  'Mobile Phones & Tablets': {
    template: `Brand: \nModel: \nRAM: \nStorage: \nCondition: \nBattery health: \nColor: \nAccessories included: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New'],
      ram: ['2GB', '3GB', '4GB', '6GB', '8GB', '12GB', '16GB'],
      storage: ['16GB', '32GB', '64GB', '128GB', '256GB', '512GB', '1TB'],
      brand: ['Samsung', 'iPhone', 'Tecno', 'Infinix', 'Itel', 'Xiaomi', 'OnePlus', 'Huawei'],
    },
  },
  'Computers': {
    template: `Brand: \nModel: \nProcessor: \nRAM: \nStorage: \nScreen size: \nCondition: \nOS installed: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New'],
      ram: ['2GB', '4GB', '8GB', '16GB', '32GB'],
      storage: ['128GB SSD', '256GB SSD', '512GB SSD', '1TB HDD', '1TB SSD', '2TB HDD'],
      brand: ['HP', 'Dell', 'Lenovo', 'Apple', 'Asus', 'Acer', 'Toshiba'],
    },
  },
  'Electronics': {
    template: `Brand: \nModel: \nCondition: \nAge: \nFaults (if any): \nAccessories included: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New'],
      brand: ['Samsung', 'LG', 'Sony', 'Hisense', 'Syinix', 'Polystar'],
    },
  },
  'Home, Furniture & Appliances': {
    template: `Item: \nBrand: \nCondition: \nDimensions: \nColor: \nFaults (if any): \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New'],
    },
  },
  'Cars': {
    template: `Make: \nModel: \nYear: \nCondition: \nMileage: \nColor: \nEngine size: \nTransmission: \nFuel type: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Nigerian Used', 'Foreign Used'],
      extra: [
        { label: 'Transmission', values: ['Manual', 'Automatic'] },
        { label: 'Fuel', values: ['Petrol', 'Diesel', 'Electric', 'Hybrid'] },
      ],
    },
  },
  'Vehicles': {
    template: `Type: \nMake/Brand: \nYear: \nCondition: \nColor: \nFaults (if any): \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Nigerian Used', 'Foreign Used'],
    },
  },
  'Houses': {
    template: `Type: \nBedrooms: \nBathrooms: \nLocation: \nListing type: \nFurnished: \nFeatures: \nExtra notes: `,
    chips: {
      extra: [
        { label: 'Type', values: ['For Rent', 'For Sale', 'Short Let'] },
        { label: 'Furnished', values: ['Furnished', 'Semi-Furnished', 'Unfurnished'] },
      ],
    },
  },
  'Property': {
    template: `Property type: \nLocation: \nSize: \nListing type: \nTitle document: \nExtra notes: `,
    chips: {
      extra: [
        { label: 'Type', values: ['For Rent', 'For Sale', 'Joint Venture'] },
        { label: 'Title', values: ['C of O', 'R of O', 'Deed', 'Gazette'] },
      ],
    },
  },
  'Women clothes': {
    template: `Item type: \nBrand: \nSize: \nColor: \nCondition: \nMaterial: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New', 'Good Used'],
      extra: [{ label: 'Size', values: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] }],
    },
  },
  'Men clothes': {
    template: `Item type: \nBrand: \nSize: \nColor: \nCondition: \nMaterial: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New', 'Good Used'],
      extra: [{ label: 'Size', values: ['S', 'M', 'L', 'XL', 'XXL', '3XL'] }],
    },
  },
  'Men shoes': {
    template: `Brand: \nSize: \nColor: \nCondition: \nStyle: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New', 'Good Used'],
      extra: [{ label: 'Size', values: ['39', '40', '41', '42', '43', '44', '45', '46'] }],
    },
  },
  'Women shoes': {
    template: `Brand: \nSize: \nColor: \nCondition: \nStyle: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New', 'Good Used'],
      extra: [{ label: 'Size', values: ['36', '37', '38', '39', '40', '41', '42'] }],
    },
  },
  'Herbals and supplements': {
    template: `Product name: \nBrand: \nQuantity/Weight: \nExpiry date: \nBenefits: \nUsage instructions: `,
    chips: {},
  },
  'Health & Medicine': {
    template: `Product name: \nBrand: \nQuantity: \nExpiry date: \nPrescription required: \nExtra notes: `,
    chips: {
      extra: [{ label: 'Prescription', values: ['No prescription needed', 'Prescription required'] }],
    },
  },
  'Beauty & Personal Care': {
    template: `Product name: \nBrand: \nQuantity/Size: \nSkin type: \nExpiry date: \nExtra notes: `,
    chips: {
      extra: [{ label: 'Skin type', values: ['All skin types', 'Oily skin', 'Dry skin', 'Sensitive'] }],
    },
  },
  'Body care, soaps and perfumes': {
    template: `Product name: \nBrand: \nScent/Type: \nSize/Weight: \nExpiry date: \nExtra notes: `,
    chips: {},
  },
  'Accesories and chargers': {
    template: `Item: \nCompatible with: \nCondition: \nBrand: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New', 'Good Used'],
    },
  },
  'vehicle parts and accesories': {
    template: `Part name: \nCompatible vehicle: \nBrand: \nCondition: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Nigerian Used', 'Foreign Used'],
    },
  },
  'Gym equipments': {
    template: `Equipment: \nBrand: \nCondition: \nWeight/Size: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New', 'Good Used'],
    },
  },
  'Babies & Kids': {
    template: `Item: \nAge range: \nBrand: \nCondition: \nColor: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New', 'Good Used'],
    },
  },
  'Books': {
    template: `Title: \nAuthor: \nCondition: \nEdition: \nExtra notes: `,
    chips: {
      condition: ['Brand New', 'Like New', 'Good Used'],
    },
  },
  'Services': {
    template: `Service offered: \nExperience: \nAvailability: \nLocation/Coverage area: \nExtra notes: `,
    chips: {},
  },
  'Jobs': {
    template: `Job title: \nCompany: \nLocation: \nJob type: \nSalary range: \nRequirements: `,
    chips: {
      extra: [{ label: 'Job type', values: ['Full-time', 'Part-time', 'Contract', 'Remote'] }],
    },
  },
  'Animals & Pets': {
    template: `Animal type: \nBreed: \nAge: \nGender: \nVaccinated: \nCondition: \nExtra notes: `,
    chips: {
      extra: [
        { label: 'Gender', values: ['Male', 'Female'] },
        { label: 'Vaccinated', values: ['Yes', 'No'] },
      ],
    },
  },
};

// ── Chip group component ──────────────────────────────────────────────────────
const ChipGroup: React.FC<{
  label: string;
  values: string[];
  onSelect: (val: string) => void;
}> = ({ label, values, onSelect }) => (
  <div className="mb-2">
    <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">{label}</p>
    <div className="flex flex-wrap gap-1.5">
      {values.map(val => (
        <button
          key={val}
          type="button"
          onClick={() => onSelect(val)}
          className="text-xs font-medium px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 hover:border-indigo-300 active:scale-95 transition-all duration-150"
        >
          {val}
        </button>
      ))}
    </div>
  </div>
);

// ── Insert chip value into description at the right field line ────────────────
const insertIntoDescription = (
  description: string,
  chipValue: string,
  fieldLabel: string
): string => {
  const lines = description.split('\n');
  const labelLower = fieldLabel.toLowerCase();

  // Map of chip group label → which description field lines to target
  const fieldMap: Record<string, string[]> = {
    condition: ['condition'],
    ram: ['ram'],
    storage: ['storage'],
    brand: ['brand', 'make'],
    transmission: ['transmission'],
    fuel: ['fuel type'],
    furnished: ['furnished'],
    type: ['listing type', 'property type', 'job type', 'type'],
    title: ['title document'],
    prescription: ['prescription required'],
    'skin type': ['skin type'],
    gender: ['gender'],
    vaccinated: ['vaccinated'],
    size: ['size'],
  };

  const targets = fieldMap[labelLower] || [labelLower];

  const updated = lines.map(line => {
    const lineLower = line.toLowerCase();
    const matchesTarget = targets.some(t => lineLower.startsWith(t + ':'));
    if (matchesTarget) {
      const colonIdx = line.indexOf(':');
      return line.slice(0, colonIdx + 1) + ' ' + chipValue;
    }
    return line;
  });

  return updated.join('\n');
};

export const AddProductModal: React.FC<AddProductModalProps> = ({
  isOpen,
  onClose,
  onAddProduct,
  onUpdateProduct,
  productToEdit,
  initialData,
}) => {
  const MAX_IMAGES = 5;
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(() => {
    const saved = localStorage.getItem('nairabulk-last-category');
    return saved && CATEGORIES.includes(saved) ? saved : CATEGORIES[0];
  });
  const [price, setPrice] = useState('');
  const [location, setLocation] = useState('Lagos');
  const [nationwideDelivery, setNationwideDelivery] = useState(true);
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showChips, setShowChips] = useState(true);
  const [error, setError] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  const isEditMode = !!productToEdit;
  const templateData = CATEGORY_TEMPLATES[category];
  const hasChips = !!templateData && !!(
    templateData.chips.condition ||
    templateData.chips.ram ||
    templateData.chips.storage ||
    templateData.chips.brand ||
    templateData.chips.extra?.length
  );

  // Auto-fill description template when category changes (new listings only)
  useEffect(() => {
    if (!isEditMode) {
      const tmpl = CATEGORY_TEMPLATES[category];
      if (tmpl) {
        const currentLines = description.split('\n');
        // Only treat the description as "still a template" when every non-empty
        // line is a blank `Label:` placeholder (no value typed / imported).
        const looksLikeTemplate = currentLines.every(
          l => l.trim() === '' || /^[^:\n]+:\s*$/.test(l)
        );
        if (!description.trim() || looksLikeTemplate) setDescription(tmpl.template);
      }
    }
  }, [category, isEditMode]);

  useEffect(() => {
    if (isOpen) {
      if (productToEdit) {
        setTitle(productToEdit.title);
        setCategory(productToEdit.category);
        setPrice(String(productToEdit.price));
        setLocation(productToEdit.location || 'Lagos');
        setNationwideDelivery(productToEdit.nationwideDelivery ?? true);
        setDescription(productToEdit.description);
        setImages(productToEdit.images || []);
        setError('');
      } else if (initialData) {
        resetForm();
        const impCat = initialData.category && CATEGORIES.includes(initialData.category)
          ? initialData.category
          : null;
        if (impCat) setCategory(impCat);
        if (initialData.title) setTitle(String(initialData.title));
        if (initialData.price !== undefined && initialData.price !== null && initialData.price !== '') {
          setPrice(String(initialData.price).replace(/[^\d.]/g, ''));
        }
        if (initialData.description) {
          setDescription(String(initialData.description));
        } else if (impCat) {
          setDescription(CATEGORY_TEMPLATES[impCat]?.template || '');
        }
        const impImages = Array.isArray(initialData.images)
          ? initialData.images.filter(Boolean)
          : initialData.image ? [initialData.image] : [];
        if (impImages.length > 0) setImages(impImages.slice(0, MAX_IMAGES));
        setError('');
      } else {
        resetForm();
      }
    }
  }, [isOpen, productToEdit, initialData]);

  const resetForm = () => {
    const savedCategory = localStorage.getItem('nairabulk-last-category');
    const cat = savedCategory && CATEGORIES.includes(savedCategory) ? savedCategory : CATEGORIES[0];
    setTitle('');
    setCategory(cat);
    setPrice('');
    setLocation('Lagos');
    setNationwideDelivery(true);
    setDescription(CATEGORY_TEMPLATES[cat]?.template || '');
    setImages([]);
    setIsProcessing(false);
    setShowChips(true);
    setError('');
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) {
      setError('You can upload up to ' + MAX_IMAGES + ' photos.');
      return;
    }
    try {
      setIsProcessing(true);
      setError('');
      const compressed: string[] = [];
      for (const file of files.slice(0, remaining)) {
        try {
          compressed.push(await compressImage(file));
        } catch (err) {
          console.error('Image error:', err);
        }
      }
      if (compressed.length > 0) setImages(prev => [...prev, ...compressed].slice(0, MAX_IMAGES));
      if (files.length > remaining) setError('Only the first ' + MAX_IMAGES + ' photos were added.');
    } finally {
      setIsProcessing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const removeImage = (index: number) => setImages(prev => prev.filter((_, i) => i !== index));

  const moveImage = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    setImages(prev => {
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      copy.splice(to, 0, item);
      return copy;
    });
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleChipSelect = (chipValue: string, fieldLabel: string) => {
    setDescription(prev => insertIntoDescription(prev, chipValue, fieldLabel));
    setTimeout(() => descriptionRef.current?.focus(), 50);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError('Please enter a title for your listing.'); return; }
    if (!category) { setError('Please choose a category.'); return; }
    if (images.length === 0) { setError('Please add at least one photo.'); return; }
    if (!price || Number(price) <= 0) { setError('Please enter a valid price.'); return; }
    if (!description.trim()) { setError('Please add a description.'); return; }
    if (!location) { setError('Please select a location.'); return; }
    setError('');
    localStorage.setItem('nairabulk-last-category', category);
    if (isEditMode) {
      onUpdateProduct({ ...productToEdit, title: title.trim(), category, price: Number(price), description, images, location, nationwideDelivery });
    } else {
      onAddProduct({ title: title.trim(), category, price: Number(price), description, images, location, nationwideDelivery });
    }
    handleClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-white dark:bg-gray-950 overflow-y-auto" style={{ fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}>
      <div className="max-w-2xl mx-auto min-h-full flex flex-col">
        {/* Top bar */}
        <div className="sticky top-0 z-10 bg-white dark:bg-gray-950 flex items-center h-14 px-3 border-b border-gray-100 dark:border-gray-800">
          <button type="button" onClick={handleClose} className="w-10 h-10 flex items-center justify-center -ml-1 text-[#4338CA]" aria-label="Back">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
          </button>
          <h1 className="text-[#4338CA] font-semibold text-[17px] flex-1">{isEditMode ? 'Edit listing' : 'List an item'}</h1>
          <button type="button" onClick={handleClose} className="text-xs font-medium text-[#4338CA] px-2 py-1">Clear</button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1">
          <div className="h-2 bg-[#F4F2ED] dark:bg-gray-900" />

          {/* Title + Category */}
          <div className="px-4 py-3 space-y-3 bg-white dark:bg-gray-950">
            <div>
              <p className="text-right text-xs text-gray-400 mb-1">{title.length} / 70</p>
              <input
                type="text"
                value={title}
                maxLength={70}
                onChange={e => { setTitle(e.target.value); setError(''); }}
                placeholder="Title*"
                className="w-full h-12 px-4 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 text-[15px] placeholder-gray-500 focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA]"
                required
              />
            </div>
            <div className="relative">
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                aria-label="Category"
                className="w-full h-12 px-4 pr-10 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 text-[15px] appearance-none focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA]"
              >
                {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
              </select>
              <svg className="w-5 h-5 text-gray-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
              </svg>
            </div>
          </div>

          <div className="h-2 bg-[#F4F2ED] dark:bg-gray-900" />

          {/* Photos */}
          <div className="px-4 py-4 bg-white dark:bg-gray-950">
            <p className="text-[15px] font-medium text-gray-700 dark:text-gray-200">Add photo</p>
            <p className="text-[13px] text-[#4338CA] mt-1 leading-snug">
              First picture is the title picture. You can change the order of photos: just grab your photos and drag.
            </p>
            <div className="grid grid-cols-4 gap-2 mt-3">
              {images.map((img, index) => (
                <div
                  key={index}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => { e.preventDefault(); if (dragIndex !== null) moveImage(dragIndex, index); setDragIndex(null); }}
                  className={`relative aspect-square rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 border-2 ${dragIndex === index ? 'border-[#4338CA]' : 'border-transparent'}`}
                >
                  <img src={img} alt={`Photo ${index + 1}`} className="w-full h-full object-cover" />
                  {index === 0 && (
                    <span className="absolute bottom-1 left-1 bg-[#4338CA] text-white text-[9px] font-bold px-1.5 py-0.5 rounded">Cover</span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    aria-label="Remove photo"
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center"
                  >
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
                  </button>
                  {images.length > 1 && (
                    <div className="absolute bottom-1 right-1 flex gap-1">
                      {index > 0 && (
                        <button type="button" onClick={() => moveImage(index, index - 1)} aria-label="Move left" className="w-5 h-5 rounded bg-black/60 text-white flex items-center justify-center text-[11px]">‹</button>
                      )}
                      {index < images.length - 1 && (
                        <button type="button" onClick={() => moveImage(index, index + 1)} aria-label="Move right" className="w-5 h-5 rounded bg-black/60 text-white flex items-center justify-center text-[11px]">›</button>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {images.length < MAX_IMAGES && (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={isProcessing}
                  className="aspect-square rounded-lg bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center text-[#4338CA] text-3xl font-light disabled:opacity-60"
                  aria-label="Add photo"
                >
                  {isProcessing ? <span className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#4338CA]" /> : '+'}
                </button>
              )}
            </div>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/*"
              multiple
              className="hidden"
              onChange={e => handleFiles(e.target.files)}
            />
            <p className="text-xs text-gray-400 mt-2.5">Supported formats: JPG, PNG, WEBP. Max 10MB</p>
            <p className="text-xs text-gray-400">{images.length}/{MAX_IMAGES} photos</p>
          </div>

          <div className="h-2 bg-[#F4F2ED] dark:bg-gray-900" />

          {/* Price + Location */}
          <div className="px-4 py-3 bg-white dark:bg-gray-950">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center h-12 rounded-lg border border-gray-300 dark:border-gray-700 px-3 focus-within:border-[#4338CA] focus-within:ring-1 focus-within:ring-[#4338CA]">
                <span className="text-gray-500 mr-2">₦</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={price}
                  onChange={e => { setPrice(e.target.value); setError(''); }}
                  placeholder="Price*"
                  className="w-full bg-transparent text-gray-900 dark:text-gray-100 text-[15px] focus:outline-none"
                  required
                />
              </div>
              <div className="relative">
                <select
                  value={location}
                  onChange={e => { setLocation(e.target.value); setError(''); }}
                  aria-label="Select Location"
                  className="w-full h-12 px-4 pr-9 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 text-[15px] appearance-none focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA]"
                >
                  {NIGERIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <svg className="w-5 h-5 text-gray-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                </svg>
              </div>
            </div>

            {/* Nationwide delivery toggle */}
            <div className="flex items-center justify-between gap-3 mt-3">
              <div>
                <p className="text-[15px] font-medium text-gray-700 dark:text-gray-200">Nationwide delivery</p>
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">Buyers anywhere in Nigeria can order this item</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={nationwideDelivery}
                aria-label="Nationwide delivery"
                onClick={() => setNationwideDelivery(v => !v)}
                className={`relative w-12 h-7 rounded-full flex-shrink-0 transition-colors duration-200 ${nationwideDelivery ? 'bg-[#4338CA]' : 'bg-gray-300 dark:bg-gray-700'}`}
              >
                <span className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${nationwideDelivery ? 'translate-x-5' : ''}`} />
              </button>
            </div>
          </div>

          <div className="h-2 bg-[#F4F2ED] dark:bg-gray-900" />

          {/* Description + chips */}
          <div className="px-4 py-4 space-y-3 bg-white dark:bg-gray-950">
            {hasChips && (
              <div className="bg-[#F5F7FF] dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-800/40 rounded-xl p-3">
                <button
                  type="button"
                  onClick={() => setShowChips(v => !v)}
                  className="w-full flex items-center justify-between"
                >
                  <span className="text-xs font-bold text-[#4338CA]">Quick fill — tap to add specs</span>
                  <svg className={`w-4 h-4 text-[#4338CA] transition-transform duration-200 ${showChips ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                  </svg>
                </button>
                {showChips && (
                  <div className="space-y-1 mt-2.5">
                    {templateData.chips.condition && <ChipGroup label="Condition" values={templateData.chips.condition} onSelect={v => handleChipSelect(v, 'condition')} />}
                    {templateData.chips.brand && <ChipGroup label="Brand" values={templateData.chips.brand} onSelect={v => handleChipSelect(v, 'brand')} />}
                    {templateData.chips.ram && <ChipGroup label="RAM" values={templateData.chips.ram} onSelect={v => handleChipSelect(v, 'ram')} />}
                    {templateData.chips.storage && <ChipGroup label="Storage" values={templateData.chips.storage} onSelect={v => handleChipSelect(v, 'storage')} />}
                    {templateData.chips.extra?.map(group => (
                      <ChipGroup key={group.label} label={group.label} values={group.values} onSelect={v => handleChipSelect(v, group.label)} />
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="description" className="text-xs font-semibold text-gray-500">Description*</label>
                {templateData && !isEditMode && (
                  <button
                    type="button"
                    onClick={() => setDescription(templateData.template)}
                    className="text-xs text-[#4338CA] font-semibold"
                  >
                    Reset template
                  </button>
                )}
              </div>
              <textarea
                id="description"
                ref={descriptionRef}
                value={description}
                onChange={e => { setDescription(e.target.value); setError(''); }}
                rows={8}
                className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 text-sm leading-relaxed focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA]"
                placeholder="Describe your item..."
                required
              />
            </div>
          </div>

          <div className="h-2 bg-[#F4F2ED] dark:bg-gray-900" />

          {/* Submit */}
          <div className="px-4 py-5 bg-white dark:bg-gray-950">
            {error && <p className="text-sm text-red-500 mb-3">{error}</p>}
            <button
              type="submit"
              className="w-full bg-[#4338CA] hover:bg-[#3730A3] active:bg-[#312E81] text-white font-bold py-3.5 rounded-lg text-[15px] transition-colors"
            >
              {isEditMode ? 'Save changes' : 'Publish listing'}
            </button>
            <p className="text-[11px] text-gray-500 mt-3 leading-relaxed">
              By publishing this listing, you accept our <span className="text-[#4338CA]">Terms of Use</span>, confirm that you will abide by the <span className="text-[#4338CA]">Safety Tips</span>, and declare that this posting does not include any Prohibited Items.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
};
