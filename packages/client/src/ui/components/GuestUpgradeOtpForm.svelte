<script lang="ts">
  import { userProfile } from '../state/userProfile.svelte.js';
  import { soundFX } from '../../audio/SoundFX.js';

  interface Props {
    email: string;
    password: string;
    onVerified: () => void;
    onBackToLogin: () => void;
  }

  const { email, password, onVerified, onBackToLogin }: Props = $props();
  const otpDigits = $state<string[]>(['', '', '', '', '', '']);
  const otpRefs = $state<Array<HTMLInputElement | null>>([null, null, null, null, null, null]);
  const otpJoined = $derived(otpDigits.join(''));

  async function handleVerifyOtp(e: SubmitEvent) {
    e.preventDefault();
    if (otpJoined.length !== 6 || userProfile.isLoading) return;
    soundFX.playUIClick();
    const res = await userProfile.verifyCode(
      userProfile.pendingVerificationEmail || email,
      otpJoined,
      password
    );
    if (res.ok) {
      if (userProfile.isAuthenticated && !userProfile.isGuest) onVerified();
      else onBackToLogin();
    }
  }

  function handleOtpInput(index: number, e: Event) {
    const raw = (e.currentTarget as HTMLInputElement).value.replace(/\D/g, '');
    if (!raw) {
      otpDigits[index] = '';
      return;
    }
    if (raw.length > 1) {
      const chars = raw.slice(0, 6).split('');
      for (let i = 0; i < 6; i++) otpDigits[i] = chars[i] || '';
      otpRefs[Math.min(5, chars.length)]?.focus();
      return;
    }
    otpDigits[index] = raw[0]!;
    if (index < 5) otpRefs[index + 1]?.focus();
  }

  function handleOtpKeyDown(index: number, e: KeyboardEvent) {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpDigits[index - 1] = '';
      otpRefs[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) otpRefs[index - 1]?.focus();
    else if (e.key === 'ArrowRight' && index < 5) otpRefs[index + 1]?.focus();
  }

  function handleOtpPaste(e: ClipboardEvent) {
    const pasted = e.clipboardData?.getData('text')?.replace(/\D/g, '').slice(0, 6) || '';
    if (!pasted) return;
    e.preventDefault();
    for (let i = 0; i < 6; i++) otpDigits[i] = pasted[i] || '';
    otpRefs[Math.min(5, pasted.length - 1)]?.focus();
  }
</script>

<form class="gu-form" onsubmit={handleVerifyOtp}>
  {#if userProfile.devVerificationCodeHint}
    <div class="gu-dev-hint">
      <span>Código de verificación:</span>
      <strong>{userProfile.devVerificationCodeHint}</strong>
    </div>
  {/if}

  <div class="gu-otp-row" onpaste={handleOtpPaste}>
    {#each [0, 1, 2, 3, 4, 5] as idx (idx)}
      <input
        bind:this={otpRefs[idx]}
        type="text"
        inputmode="numeric"
        maxlength="6"
        class="gu-otp-cell"
        value={otpDigits[idx]}
        aria-label={`Dígito ${idx + 1}`}
        oninput={(e) => handleOtpInput(idx, e)}
        onkeydown={(e) => handleOtpKeyDown(idx, e)}
      />
    {/each}
  </div>

  {#if userProfile.authError}
    <div class="gu-msg is-error" role="alert">{userProfile.authError}</div>
  {/if}
  {#if userProfile.authNotice}
    <div class="gu-msg is-notice">{userProfile.authNotice}</div>
  {/if}

  <button
    type="submit"
    class="gu-submit-btn"
    disabled={otpJoined.length !== 6 || userProfile.isLoading}
  >
    {userProfile.isLoading ? 'Verificando...' : 'Verificar y continuar'}
  </button>

  <div class="gu-verify-links">
    <button
      type="button"
      class="gu-link-btn"
      disabled={userProfile.isLoading}
      onclick={() => {
        soundFX.playUIClick();
        void userProfile.resendCode();
      }}
    >
      Reenviar código
    </button>
    <button type="button" class="gu-link-btn" onclick={onBackToLogin}>
      Volver a iniciar sesión
    </button>
  </div>
</form>

<style>
  .gu-form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .gu-dev-hint {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 7px 10px;
    border-radius: 7px;
    background: rgba(250, 188, 69, 0.12);
    border: 1px solid rgba(250, 188, 69, 0.35);
    font-size: 0.76rem;
    color: #fde68a;
  }
  .gu-otp-row {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 8px;
  }
  .gu-otp-cell {
    height: 44px;
    text-align: center;
    font-size: 1.15rem;
    font-weight: 800;
    border-radius: 8px;
    border: 1px solid rgba(0, 229, 255, 0.28);
    background: #0a0e17;
    color: #f8fafc;
  }
  .gu-otp-cell:focus {
    border-color: var(--focus-ring-color, #00e5ff);
  }
  .gu-otp-cell:focus-visible {
    outline: var(--focus-ring-width, 2px) solid var(--focus-ring-color, #00e5ff);
    outline-offset: var(--focus-ring-offset, 2px);
    box-shadow: 0 0 0 var(--focus-ring-width, 2px) var(--focus-ring-inner, #050811);
  }
  .gu-msg {
    padding: 8px 10px;
    border-radius: 7px;
    font-size: 0.74rem;
    line-height: 1.35;
  }
  .gu-msg.is-error {
    background: rgba(239, 68, 68, 0.15);
    border: 1px solid rgba(239, 68, 68, 0.35);
    color: #ffb4ab;
  }
  .gu-msg.is-notice {
    background: rgba(0, 229, 255, 0.1);
    border: 1px solid rgba(0, 229, 255, 0.3);
    color: #c3f5ff;
  }
  .gu-submit-btn {
    margin-top: 4px;
    width: 100%;
    padding: 10px 14px;
    border-radius: 8px;
    border: none;
    background: #fabc45;
    color: #271900;
    font-size: 0.86rem;
    font-weight: 800;
    cursor: pointer;
  }
  .gu-submit-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .gu-verify-links {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .gu-link-btn {
    background: none;
    border: none;
    padding: 4px 8px;
    color: #00e5ff;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
  }
</style>
