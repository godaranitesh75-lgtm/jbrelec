import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import api, { getApiErrorMessage } from '../api.ts';

interface Address {
  id: string;
  label: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

interface CheckoutModalProps {
  isCustomer: boolean;
  items: Array<{ productId: string; name: string; quantity: number; unitPrice: number | null }>;
  onClose: () => void;
  onOrderPlaced: (orderId: string) => void;
}

const fieldStyle = {
  padding: '12px 14px',
  border: '1px solid #d5e0e3',
  borderRadius: 8,
  width: '100%',
  boxSizing: 'border-box' as const,
};

export function CheckoutModal({ isCustomer, items, onClose, onOrderPlaced }: CheckoutModalProps) {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [useNewAddress, setUseNewAddress] = useState(false);
  const [label, setLabel] = useState('Home');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState('India');
  const [loading, setLoading] = useState(isCustomer);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const subtotal = items.every((item) => item.unitPrice !== null)
    ? Number(items.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0).toFixed(2))
    : null;
  const tax = subtotal === null ? null : Number((subtotal * 0.12).toFixed(2));
  const total = subtotal === null || tax === null ? null : Number((subtotal + tax + 49).toFixed(2));

  useEffect(() => {
    if (!isCustomer) return;

    api.get<Address[]>('/account/addresses')
      .then(({ data }) => {
        setAddresses(data);
        setSelectedAddressId(data[0]?.id ?? '');
        setUseNewAddress(data.length === 0);
        setLoading(false);
      }, () => {
        setError('Saved addresses could not be loaded. You can still add a new address below.');
        setUseNewAddress(true);
        setLoading(false);
      });
  }, [isCustomer]);

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!isCustomer) {
      setError('Sign in with a customer account to place an order.');
      return;
    }
    if (items.length === 0) {
      setError('Your cart is empty.');
      return;
    }

    setSubmitting(true);
    try {
      let addressId = selectedAddressId;
      if (useNewAddress || !addressId) {
        const addressResponse = await api.post<Address>('/account/addresses', {
          label: label.trim(),
          line1: line1.trim(),
          line2: line2.trim() || undefined,
          city: city.trim(),
          state: state.trim(),
          postalCode: postalCode.trim(),
          country: country.trim(),
        });
        addressId = addressResponse.data.id;
        setAddresses((current) => [...current, addressResponse.data]);
        setSelectedAddressId(addressId);
        setUseNewAddress(false);
      }

      const response = await api.post<{ id: string }>('/orders', {
        shippingAddressId: addressId,
        items: items.map(({ productId, quantity }) => ({ productId, quantity })),
      });
      onOrderPlaced(response.data.id);
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'The order could not be placed. Please check your details and try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop modal-backdrop--scrollable" onClick={onClose}>
      <section
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="checkout-title">Place your order</h2>
          <button type="button" onClick={onClose} className="modal-close" aria-label="Close checkout">✕</button>
        </div>

        {!isCustomer ? (
          <div>
            <p>Sign in or create a customer account to place and track an order.</p>
            <div style={{ display: 'flex', gap: 12 }}>
              <Link className="button button-orange" to="/login" onClick={onClose}>Sign in</Link>
              <Link className="button button-navy" to="/register" onClick={onClose}>Create account</Link>
            </div>
          </div>
        ) : loading ? (
          <p>Loading your delivery addresses…</p>
        ) : (
          <form onSubmit={placeOrder} style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'grid', gap: 8 }}>
              {items.map((item) => (
                <div key={item.productId} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span>{item.name} × {item.quantity}</span>
                  <span>{item.unitPrice === null ? 'Current price unavailable' : `₹${(item.unitPrice * item.quantity).toFixed(2)}`}</span>
                </div>
              ))}
              {subtotal !== null && tax !== null && total !== null ? (
                <>
                  <div style={{ borderTop: '1px solid #d5e0e3', paddingTop: 8 }}>Subtotal: ₹{subtotal.toFixed(2)}</div>
                  <div>Tax (12%): ₹{tax.toFixed(2)}</div>
                  <div>Delivery fee: ₹49.00</div>
                  <strong>Estimated total: ₹{total.toFixed(2)}</strong>
                </>
              ) : (
                <p>Current product prices are unavailable. The server will calculate the total using current prices.</p>
              )}
              <p>Stock and prices are rechecked when you submit the order.</p>
            </div>

            {addresses.length > 0 && !useNewAddress && (
              <>
                <label>
                  Delivery address
                  <select
                    value={selectedAddressId}
                    onChange={(event) => setSelectedAddressId(event.target.value)}
                    required
                    style={fieldStyle}
                  >
                    {addresses.map((address) => (
                      <option key={address.id} value={address.id}>
                        {address.label}: {address.line1}, {address.city}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="text-link" onClick={() => setUseNewAddress(true)}>
                  Add a new address
                </button>
              </>
            )}

            {(useNewAddress || addresses.length === 0) && (
              <>
                {addresses.length > 0 && (
                  <button type="button" className="text-link" onClick={() => setUseNewAddress(false)}>
                    Use a saved address
                  </button>
                )}
                <label>Address label<input required value={label} onChange={(event) => setLabel(event.target.value)} style={fieldStyle} /></label>
                <label>Address line 1<input required value={line1} onChange={(event) => setLine1(event.target.value)} style={fieldStyle} /></label>
                <label>Address line 2<input value={line2} onChange={(event) => setLine2(event.target.value)} style={fieldStyle} /></label>
                <label>City<input required value={city} onChange={(event) => setCity(event.target.value)} style={fieldStyle} /></label>
                <label>State<input required value={state} onChange={(event) => setState(event.target.value)} style={fieldStyle} /></label>
                <label>Postal code<input required value={postalCode} onChange={(event) => setPostalCode(event.target.value)} style={fieldStyle} /></label>
                <label>Country<input required value={country} onChange={(event) => setCountry(event.target.value)} style={fieldStyle} /></label>
              </>
            )}

            {error && <p role="alert" className="form-error">{error}</p>}
            <button type="submit" className="button button-orange" disabled={submitting}>
              {submitting ? 'Placing order…' : 'Place order'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
