import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, BackHandler, Linking, Pressable, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { Button, Card, EmptyState, Ionicons, LoadingView } from '@/components/ui';
import { colors, font, spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { rupee } from '@/lib/format';
import { queryClient } from '@/lib/queries';
import type { PaymentPayload } from '@/lib/types';
import { usePendingPayment } from '@/store/ui';

/**
 * Razorpay Standard Checkout inside a WebView – works in Expo Go and dev builds without a native SDK.
 * UPI intent links (upi://, phonepe://, tez://, paytmmp://…) are handed to the installed UPI apps.
 */
export default function PaymentScreen() {
  const pending = usePendingPayment((s) => s.pending);
  if (!pending) {
    return <EmptyState icon="card-outline" tone="neutral" title="No payment in progress" action="Go to my orders" onAction={() => router.replace('/(tabs)/orders')} />;
  }
  return <PaymentFlow key={pending.payment.gatewayOrderId} orderId={pending.orderId} orderNumber={pending.orderNumber} payment={pending.payment} />;
}

const NOT_COMPLETED = 'Payment was not completed. You can retry from the order page within 15 minutes.';

function PaymentFlow({ orderId, orderNumber, payment }: { orderId: string; orderNumber: string; payment: PaymentPayload }) {
  const [verifying, setVerifying] = useState(false);

  const goToOrder = (placed: boolean) => {
    usePendingPayment.getState().setPending(null);
    void queryClient.invalidateQueries({ queryKey: ['orders'] });
    router.replace({ pathname: '/order/[id]', params: { id: orderId, ...(placed ? { placed: '1' } : {}) } });
  };

  async function verify(paymentId: string, signature: string) {
    setVerifying(true);
    try {
      await api('/payments/verify', {
        method: 'POST',
        body: { gatewayOrderId: payment.gatewayOrderId, paymentId, signature },
      });
      goToOrder(true);
    } catch (e) {
      Alert.alert('Payment verification pending', `${errorMessage(e)}\n\nIf money was debited, your order will be confirmed automatically in a few minutes.`, [
        { text: 'OK', onPress: () => goToOrder(false) },
      ]);
    } finally {
      setVerifying(false);
    }
  }

  function cancelled(message = NOT_COMPLETED) {
    Alert.alert('Payment not completed', message, [{ text: 'OK', onPress: () => goToOrder(false) }]);
  }

  // Android hardware back: treat as "payment not completed" instead of silently leaving
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      Alert.alert('Payment not completed', NOT_COMPLETED, [
        {
          text: 'OK',
          onPress: () => {
            usePendingPayment.getState().setPending(null);
            router.replace({ pathname: '/order/[id]', params: { id: orderId } });
          },
        },
      ]);
      return true;
    });
    return () => sub.remove();
  }, [orderId]);

  if (verifying) return <LoadingView label="Confirming your payment…" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable onPress={() => cancelled()} hitSlop={10}>
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          ),
        }}
      />
      {payment.mock ? (
        <MockCheckout
          orderNumber={orderNumber}
          payment={payment}
          onSuccess={() => verify(`pay_mock_${Date.now()}`, 'mock')}
          onFail={() => cancelled('Simulated payment failure.')}
        />
      ) : (
        <WebView
          originWhitelist={['*']}
          source={{ html: checkoutHtml(payment), baseUrl: 'https://checkout.razorpay.com' }}
          onMessage={(e: WebViewMessageEvent): void => {
            const msg = JSON.parse(e.nativeEvent.data) as { type: string; paymentId?: string; signature?: string; reason?: string };
            if (msg.type === 'success' && msg.paymentId && msg.signature) void verify(msg.paymentId, msg.signature);
            else if (msg.type === 'dismiss') cancelled();
            else if (msg.type === 'failed') cancelled(msg.reason ?? 'Payment failed. Please try again.');
          }}
          onShouldStartLoadWithRequest={(req) => {
            if (/^https?:|^about:|^data:/.test(req.url)) return true;
            Linking.openURL(req.url).catch(() => Alert.alert('App not found', 'Please install the UPI app or choose another payment method.'));
            return false;
          }}
          startInLoadingState
          renderLoading={() => <LoadingView label="Opening secure payment…" />}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
        />
      )}
    </View>
  );
}

function checkoutHtml(p: PaymentPayload) {
  const options = {
    key: p.keyId,
    amount: p.amount,
    currency: p.currency,
    name: p.name,
    description: p.description,
    order_id: p.gatewayOrderId,
    prefill: p.prefill,
    theme: { color: colors.primary },
  };
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<script src="https://checkout.razorpay.com/v1/checkout.js"></script></head><body style="background:#fff">
<script>
function post(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));}
var o=${JSON.stringify(options)};
o.handler=function(r){post({type:'success',paymentId:r.razorpay_payment_id,signature:r.razorpay_signature});};
o.modal={ondismiss:function(){post({type:'dismiss'});},confirm_close:true};
var rzp=new Razorpay(o);
rzp.on('payment.failed',function(r){post({type:'failed',reason:r&&r.error&&r.error.description});});
rzp.open();
</script></body></html>`;
}

/** Shown when the API runs without Razorpay keys (development). */
function MockCheckout({ orderNumber, payment, onSuccess, onFail }: { orderNumber: string; payment: PaymentPayload; onSuccess: () => void; onFail: () => void }) {
  return (
    <View style={{ flex: 1, padding: spacing.xl, justifyContent: 'center', gap: spacing.lg }}>
      <Card style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.yellowSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="flask-outline" size={30} color="#7A5A00" />
        </View>
        <Text style={font.h2}>Test payment mode</Text>
        <Text style={[font.small, { textAlign: 'center' }]}>
          No money is taken. Payments are simulated until online payments are switched on for the shop.
        </Text>
        <Text style={[font.h1, { marginTop: spacing.md }]}>{rupee(payment.amount)}</Text>
        <Text style={font.small}>Order #{orderNumber}</Text>
      </Card>
      <Button title="Simulate successful payment" size="lg" icon="checkmark-circle" onPress={onSuccess} />
      <Button title="Simulate failure" size="lg" variant="outline" onPress={onFail} />
    </View>
  );
}
