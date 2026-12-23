import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import api from '../../api/axios';
import toast from 'react-hot-toast';
import {
  FaArrowLeft,
  FaCheckCircle,
  FaCopy,
  FaExternalLinkAlt,
  FaMobileAlt,
  FaMoneyBillWave,
  FaShieldAlt,
  FaTractor,
  FaShoppingBag,
} from 'react-icons/fa';

const MERCHANT_UPI_ID = import.meta.env.VITE_MERCHANT_UPI_ID || 'farmfusion@upi';
const MERCHANT_NAME = 'Farm Fusion';

const UPI_APPS = [
  {
    id: 'BHIM',
    name: 'BHIM UPI',
    tagline: 'NPCI Official UPI App',
    color: 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300',
    badge: 'bg-emerald-500 text-white',
    schemePrefix: 'bhim://upi/pay',
  },
  {
    id: 'PHONEPE',
    name: 'PhonePe',
    tagline: 'Fast & Instant UPI',
    color: 'border-purple-500/60 bg-purple-500/10 text-purple-300',
    badge: 'bg-purple-600 text-white',
    schemePrefix: 'phonepe://pay',
  },
  {
    id: 'PAYTM',
    name: 'Paytm',
    tagline: 'UPI / Wallet Ready',
    color: 'border-sky-500/60 bg-sky-500/10 text-sky-300',
    badge: 'bg-sky-500 text-white',
    schemePrefix: 'paytmmp://pay',
  },
];

export default function PaymentCheckout() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const type = searchParams.get('type') === 'equipment' ? 'equipment' : 'order';
  const id = searchParams.get('id');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');

  const [paymentMethod, setPaymentMethod] = useState('ONLINE_UPI');
  const [upiApp, setUpiApp] = useState('PHONEPE');
  const [upiId, setUpiId] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [confirmed, setConfirmed] = useState(null);

  useEffect(() => {
    if (!id) {
      setError('Missing order or booking ID.');
      setLoading(false);
      return;
    }

    const fetchTarget = async () => {
      setLoading(true);
      setError('');
      try {
        if (type === 'equipment') {
          const { data } = await api.get(`/equipment/bookings/${id}`);
          setRecord(data.booking || data.data || null);
        } else {
          const { data } = await api.get(`/orders/${id}`);
          setRecord(data.order || data.data || null);
        }
      } catch (err) {
        const msg =
          err.response?.data?.error?.message ||
          err.response?.data?.message ||
          `Failed to load ${type === 'equipment' ? 'rental booking' : 'order'}.`;
        setError(msg);
      } finally {
        setLoading(false);
      }
    };

    fetchTarget();
  }, [type, id]);

  const totalAmount = useMemo(() => {
    if (!record) return 0;
    if (type === 'equipment') {
      return Number(record.totalPrice ?? Math.round((record.totalCents || 0) / 100));
    }
    return Number(record.totalAmount ?? (record.totalCents ? record.totalCents / 100 : 0));
  }, [record, type]);

  const shortRef = id ? id.slice(-8).toUpperCase() : 'ORDER';

  const upiQuery = useMemo(() => {
    const params = new URLSearchParams({
      pa: MERCHANT_UPI_ID,
      pn: MERCHANT_NAME,
      am: totalAmount.toFixed(2),
      cu: 'INR',
      tn: `${type === 'equipment' ? 'FarmFusion Rental' : 'FarmFusion Order'} ${shortRef}`,
    });
    return params.toString();
  }, [totalAmount, type, shortRef]);

  const upiDeepLink = `upi://pay?${upiQuery}`;

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(MERCHANT_UPI_ID);
      toast.success(`Copied ${MERCHANT_UPI_ID}`);
    } catch {
      toast.success(`UPI ID: ${MERCHANT_UPI_ID}`);
    }
  };

  const handleConfirmPayment = async (e) => {
    e.preventDefault();
    if (!id) return;

    if (paymentMethod === 'ONLINE_UPI' && transactionRef.trim() && transactionRef.trim().length < 6) {
      return toast.error('UTR / Transaction ID must be at least 6 characters.');
    }

    setSubmitting(true);
    try {
      const endpoint =
        type === 'equipment' ? `/equipment/bookings/${id}/pay` : `/orders/${id}/pay`;
      const payload =
        paymentMethod === 'COD'
          ? { paymentMethod: 'COD' }
          : {
              paymentMethod: 'ONLINE_UPI',
              upiApp,
              upiId: upiId.trim(),
              transactionRef: transactionRef.trim(),
            };

      const { data } = await api.post(endpoint, payload);
      if (data.success) {
        toast.success(data.message || 'Payment method confirmed!');
        setConfirmed({
          method: paymentMethod,
          upiApp: paymentMethod === 'ONLINE_UPI' ? upiApp : null,
          record: data.booking || data.order || record,
          message: data.message,
        });
      }
    } catch (err) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to confirm payment.';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="spinner-wrap">
        <div className="spinner"></div>
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="fade-in max-w-2xl mx-auto card p-10 text-center">
        <h2 className="text-xl font-bold text-danger mb-2">Unable to load payment details</h2>
        <p className="text-sm text-text-muted mb-6">{error || 'Record not found.'}</p>
        <Link
          to={type === 'equipment' ? '/farmer/equipment' : '/farmer/orders'}
          className="btn btn-primary"
        >
          Go Back
        </Link>
      </div>
    );
  }

  if (confirmed) {
    const dest = type === 'equipment' ? '/farmer/equipment?tab=bookings' : '/farmer/orders';
    return (
      <div className="fade-in max-w-2xl mx-auto">
        <div className="card p-10 text-center border border-success/40">
          <FaCheckCircle className="text-5xl text-success mx-auto mb-4" />
          <h1 className="text-2xl font-black mb-2">
            {confirmed.method === 'COD'
              ? 'Order Confirmed — Cash on Delivery'
              : `Payment Confirmed via ${confirmed.upiApp} UPI`}
          </h1>
          <p className="text-sm text-text-muted mb-6">{confirmed.message}</p>

          <div className="p-4 rounded-xl bg-bg-elevated border border-border text-left text-sm space-y-2 mb-6">
            <div className="flex justify-between">
              <span className="text-text-muted">Reference ID</span>
              <span className="font-mono font-bold">
                {confirmed.record?.paymentRef || shortRef}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Total Amount</span>
              <span className="font-black text-gold">₹{totalAmount.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Payment Method</span>
              <span className="font-bold">
                {confirmed.method === 'COD'
                  ? 'Cash on Delivery (Pay at Delivery/Pickup)'
                  : `Online UPI (${confirmed.upiApp})`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-muted">Status</span>
              <span className="badge badge-green uppercase">
                {confirmed.record?.paymentStatus || 'CONFIRMED'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate(dest)}
            className="btn btn-primary px-8"
          >
            {type === 'equipment' ? 'View My Equipment Bookings' : 'View My Orders'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fade-in max-w-5xl mx-auto">
      <button
        type="button"
        onClick={() =>
          navigate(type === 'equipment' ? '/farmer/equipment?tab=bookings' : '/farmer/orders')
        }
        className="btn btn-outline btn-sm mb-6 flex items-center gap-2"
      >
        <FaArrowLeft /> Back to {type === 'equipment' ? 'Equipment Rental' : 'Orders'}
      </button>

      <div className="page-header mb-6">
        <h1 className="page-title flex items-center gap-3">
          <FaShieldAlt className="text-primary-light" /> Select Payment Method
        </h1>
        <p className="page-subtitle">
          Complete your {type === 'equipment' ? 'equipment rental booking' : 'marketplace order'} (#{shortRef}) via Online UPI (BHIM, PhonePe, Paytm) or Cash on Delivery.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Payment Selection */}
        <form onSubmit={handleConfirmPayment} className="lg:col-span-2 space-y-6">
          <div className="card p-6 space-y-4">
            <h3 className="text-lg font-bold border-b border-border pb-3">
              Choose How You Want to Pay
            </h3>

            {/* Option 1: Online UPI */}
            <label
              className={`block p-4 rounded-xl border-2 cursor-pointer transition-all ${
                paymentMethod === 'ONLINE_UPI'
                  ? 'border-primary bg-primary/10'
                  : 'border-border hover:border-primary/40 bg-bg-elevated'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === 'ONLINE_UPI'}
                  onChange={() => setPaymentMethod('ONLINE_UPI')}
                  className="mt-1 w-4 h-4 accent-primary"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold flex items-center gap-2">
                      <FaMobileAlt className="text-primary-light" /> Online Payment (UPI)
                    </span>
                    <span className="badge badge-green !text-[10px]">Instant • Zero Fee</span>
                  </div>
                  <p className="text-xs text-text-muted mt-1">
                    Pay directly using BHIM, PhonePe, or Paytm UPI apps.
                  </p>
                </div>
              </div>
            </label>

            {paymentMethod === 'ONLINE_UPI' && (
              <div className="pl-2 md:pl-6 space-y-5 pt-2">
                <div>
                  <p className="text-xs font-bold uppercase text-text-muted mb-3">
                    Select UPI App
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {UPI_APPS.map((app) => {
                      const active = upiApp === app.id;
                      return (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => setUpiApp(app.id)}
                          className={`p-4 rounded-xl border-2 text-left transition-all ${
                            active
                              ? `${app.color} scale-[1.01]`
                              : 'border-border bg-bg-elevated hover:border-primary/40'
                          }`}
                        >
                          <span
                            className={`inline-block text-[10px] font-black px-2 py-0.5 rounded mb-2 ${
                              active ? app.badge : 'bg-bg-surface text-text-muted'
                            }`}
                          >
                            {app.id}
                          </span>
                          <p className="font-bold text-sm text-text-primary">{app.name}</p>
                          <p className="text-[11px] text-text-muted">{app.tagline}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Merchant UPI Details + Deep Link */}
                <div className="p-4 rounded-xl bg-bg-surface border border-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-text-muted uppercase font-bold">
                        Pay to Farm Fusion UPI ID
                      </p>
                      <p className="font-mono font-bold text-gold text-base">{MERCHANT_UPI_ID}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleCopyUpi}
                        className="btn btn-outline btn-sm flex items-center gap-1"
                      >
                        <FaCopy /> Copy ID
                      </button>
                      <a
                        href={upiDeepLink}
                        className="btn btn-primary btn-sm flex items-center gap-1"
                      >
                        <FaExternalLinkAlt /> Open {upiApp}
                      </a>
                    </div>
                  </div>
                  <p className="text-[11px] text-text-muted">
                    Amount pre-filled: <span className="font-bold text-text-primary">₹{totalAmount.toLocaleString('en-IN')}</span>. After paying in your {upiApp} app, enter the 12-digit UTR / Transaction ID below for instant verification (or leave blank to confirm as pending verification).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label text-xs">Your UPI ID (Optional)</label>
                    <input
                      type="text"
                      className="form-input text-sm"
                      placeholder="name@ybl / name@paytm / name@upi"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label text-xs">UTR / Transaction Reference (Optional)</label>
                    <input
                      type="text"
                      className="form-input text-sm font-mono"
                      placeholder="e.g. 435612345678"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Option 2: Cash on Delivery */}
            <label
              className={`block p-4 rounded-xl border-2 cursor-pointer transition-all ${
                paymentMethod === 'COD'
                  ? 'border-gold bg-gold/10'
                  : 'border-border hover:border-gold/40 bg-bg-elevated'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === 'COD'}
                  onChange={() => setPaymentMethod('COD')}
                  className="mt-1 w-4 h-4 accent-amber-500"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold flex items-center gap-2">
                      <FaMoneyBillWave className="text-gold" /> Cash on Delivery (COD)
                    </span>
                    <span className="badge badge-gold !text-[10px]">Pay at Delivery</span>
                  </div>
                  <p className="text-xs text-text-muted mt-1">
                    {type === 'equipment'
                      ? 'Pay ₹' + totalAmount.toLocaleString('en-IN') + ' in cash or UPI when the equipment arrives at your farm.'
                      : 'Pay ₹' + totalAmount.toLocaleString('en-IN') + ' in cash when your order is delivered to your address.'}
                  </p>
                </div>
              </div>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn btn-primary btn-full py-4 text-base font-bold flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <span className="spinner w-4 h-4 border-2"></span> Confirming...
              </>
            ) : paymentMethod === 'COD' ? (
              <>
                <FaMoneyBillWave /> Confirm Cash on Delivery (₹{totalAmount.toLocaleString('en-IN')})
              </>
            ) : (
              <>
                <FaMobileAlt /> Confirm {upiApp} UPI Payment (₹{totalAmount.toLocaleString('en-IN')})
              </>
            )}
          </button>
        </form>

        {/* Right: Order / Rental Summary */}
        <div className="space-y-4">
          <div className="card p-6">
            <h3 className="text-base font-bold border-b border-border pb-3 mb-4 flex items-center gap-2">
              {type === 'equipment' ? (
                <>
                  <FaTractor className="text-gold" /> Rental Summary
                </>
              ) : (
                <>
                  <FaShoppingBag className="text-primary-light" /> Order Summary
                </>
              )}
            </h3>

            {type === 'equipment' ? (
              <div className="space-y-3 text-sm">
                <p className="font-bold text-text-primary">
                  {record.equipment?.name || 'Agricultural Equipment'}
                </p>
                <div className="flex justify-between text-text-muted">
                  <span>Dates</span>
                  <span className="text-text-primary text-xs">
                    {new Date(record.startDate).toLocaleDateString()} –{' '}
                    {new Date(record.endDate).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex justify-between text-text-muted">
                  <span>Duration</span>
                  <span className="text-text-primary">{record.rentalDays || record.totalDays} day(s)</span>
                </div>
                {record.needOperator && (
                  <div className="flex justify-between text-text-muted">
                    <span>Operator Charge</span>
                    <span className="text-text-primary">
                      ₹{Math.round((record.operatorChargeCents || 0) / 100).toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                <div className="text-xs text-text-muted pt-2 border-t border-border">
                  Delivery: {record.deliveryAddress}
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                {(record.items || []).map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span className="text-text-secondary truncate">
                      {item.quantity}x {item.name || item.product?.name || 'Product'}
                    </span>
                    <span className="font-semibold shrink-0">
                      ₹{((item.price || (item.priceAtPurchase ? item.priceAtPurchase / 100 : 0)) * item.quantity).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
                {record.shippingAddress && (
                  <div className="text-xs text-text-muted pt-2 border-t border-border">
                    Deliver to: {[
                      record.shippingAddress.street,
                      record.shippingAddress.city,
                      record.shippingAddress.state,
                      record.shippingAddress.pincode,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-between items-center font-black text-lg border-t border-border pt-4 mt-4">
              <span>Total Payable</span>
              <span className="text-gold">₹{totalAmount.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-bg-elevated border border-border text-xs text-text-muted flex items-start gap-2">
            <FaShieldAlt className="text-success shrink-0 mt-0.5" />
            <span>
              Your order is reserved on our server before payment. Choose BHIM, PhonePe, Paytm UPI, or Cash on Delivery safely.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
