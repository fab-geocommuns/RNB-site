'use client';

import { Input } from '@codegouvfr/react-dsfr/Input';
import { PasswordInput } from '@codegouvfr/react-dsfr/blocks/PasswordInput';
import { useState } from 'react';
import Alert from '@codegouvfr/react-dsfr/Alert';
import AltchaCaptcha from '@/components/captcha/AltchaCaptcha';
import { rnbApi, RnbApiError, rnbApiUrl } from '@/utils/rnbApi';

type CreateAccountErrors = {
  email: string[];
  username: string[];
  lastName: string[];
  firstName: string[];
  password: string[];
  confirmPassword: string[];
};

const noErrors: () => CreateAccountErrors = () => ({
  email: [],
  username: [],
  lastName: [],
  firstName: [],
  password: [],
  confirmPassword: [],
});

export default function CreateAccountForm() {
  const [createAccountErrors, setCreateAccountErrors] = useState(noErrors());
  const [genericError, setGenericError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [captchaSolution, setCaptchaSolution] = useState<string | null>(null);
  // Unmounted after each request so that every request solves a fresh
  // challenge, mounted again when the user engages with the form.
  const [captchaMounted, setCaptchaMounted] = useState(false);
  const isCaptchaEnabled = process.env.NEXT_PUBLIC_ENABLE_CAPTCHA === 'true';

  const clearError = (field: keyof CreateAccountErrors) => {
    setCreateAccountErrors({
      ...createAccountErrors,
      [field]: [],
    });
  };

  const prevalidateForm = (formElement: HTMLFormElement) => {
    const formData = new FormData(formElement);
    const email = formData.get('email');
    const username = formData.get('username');
    const password = formData.get('password');
    const confirmPassword = formData.get('confirmPassword');
    const lastName = formData.get('lastName');
    const firstName = formData.get('firstName');

    const errors: CreateAccountErrors = noErrors();
    const values = {
      email: email as string,
      username: username as string,
      password: password as string,
      confirmPassword: confirmPassword as string,
      lastName: lastName as string,
      firstName: firstName as string,
    };

    if (password !== confirmPassword) {
      errors.confirmPassword = ['Les mots de passe ne correspondent pas'];
    }

    return {
      hasErrors: Object.values(errors).some((error) => error.length > 0),
      errors,
      values,
    };
  };

  const handleSubmit = async (e: any) => {
    e.preventDefault();

    setGenericError(null);
    setSuccess(false);

    const { hasErrors, errors, values } = prevalidateForm(e.target);

    setCreateAccountErrors(errors);
    if (hasErrors) {
      return;
    }

    setCaptchaSolution(null);
    setCaptchaMounted(false);

    try {
      await rnbApi.post('/auth/users/', {
        email: values.email,
        username: values.username,
        password: values.password,
        last_name: values.lastName,
        first_name: values.firstName,
        captcha_solution: captchaSolution,
      });
      setSuccess(true);
    } catch (error) {
      if (
        error instanceof RnbApiError &&
        error.data &&
        typeof error.data === 'object'
      ) {
        const data = error.data as any;
        if (data.detail) {
          setGenericError(data.detail);
          return;
        }

        const fieldErrors = {
          email: data.email || [],
          username: data.username || [],
          lastName: data.last_name || [],
          firstName: data.first_name || [],
          confirmPassword: data.password || [],
        };
        setCreateAccountErrors({ ...createAccountErrors, ...fieldErrors });
        // Erreur sur un champ non affiché (captcha…) : message générique lisible.
        if (!Object.values(fieldErrors).some((errors) => errors.length > 0)) {
          setGenericError(error.message);
        }
        return;
      }

      setSuccess(false);
      setGenericError(
        'Une erreur est survenue lors de la création de votre compte',
      );
      throw error;
    }
  };

  if (success) {
    return (
      <div className="fr-mb-3w">
        <Alert
          description={
            <div>
              Votre compte a été créé et un email de confirmation vous a été
              envoyé.
              <br />
              <strong>Validez votre adresse email</strong> en cliquant sur le
              lien dans l&apos;email pour continuer.
            </div>
          }
          severity="success"
          closable={false}
          small={true}
        />
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      onFocus={() => setCaptchaMounted(true)}
      onInput={() => setCaptchaMounted(true)}
    >
      {genericError ? (
        <div className="fr-mb-3w">
          <Alert
            description={genericError}
            severity="error"
            closable={false}
            small={true}
          />
        </div>
      ) : null}
      <Input
        label="Email"
        nativeInputProps={{
          name: 'email',
          type: 'email',
          required: true,
          onChange: (e) => clearError('email'),
        }}
        hintText="Obligatoire mais ne sera pas visible publiquement sur le site"
        state={createAccountErrors.email.length > 0 ? 'error' : 'default'}
        stateRelatedMessage={createAccountErrors.email}
      />
      <Input
        label="Nom d'utilisateur"
        nativeInputProps={{
          name: 'username',
          required: true,
          onChange: (e) => clearError('username'),
        }}
        hintText="Obligatoire et visible publiquement sur le site"
        state={createAccountErrors.username.length > 0 ? 'error' : 'default'}
        stateRelatedMessage={createAccountErrors.username}
      />
      <Input
        label="Nom"
        nativeInputProps={{
          name: 'lastName',
          onChange: (e) => clearError('lastName'),
        }}
        state={createAccountErrors.lastName.length > 0 ? 'error' : 'default'}
        stateRelatedMessage={createAccountErrors.lastName}
      />
      <Input
        label="Prénom"
        nativeInputProps={{
          name: 'firstName',
          onChange: (e) => clearError('firstName'),
        }}
        state={createAccountErrors.firstName.length > 0 ? 'error' : 'default'}
        stateRelatedMessage={createAccountErrors.firstName}
      />
      <PasswordInput
        label="Mot de passe"
        nativeInputProps={{
          name: 'password',
          required: true,
          onChange: (e) => clearError('password'),
        }}
      />
      <PasswordInput
        label="Confirmation du mot de passe"
        messagesHint=""
        messages={createAccountErrors.confirmPassword.map((errorMessage) => ({
          severity: 'error',
          message: errorMessage,
        }))}
        nativeInputProps={{
          name: 'confirmPassword',
          required: true,
          onChange: (e) => clearError('confirmPassword'),
        }}
      />
      <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
        <button
          style={{ flex: '0 0 auto' }}
          disabled={!captchaSolution && isCaptchaEnabled}
          className="fr-btn"
          type="submit"
        >
          Créer un compte
        </button>
        {isCaptchaEnabled && captchaMounted && (
          <div style={{ flex: '1 0 0' }}>
            <AltchaCaptcha
              challengeUrl={rnbApiUrl('auth/captcha/challenge/')}
              onChange={setCaptchaSolution}
            />
          </div>
        )}
      </div>
      <p className="fr-mt-3w">
        Vous avez déjà un compte RNB ?{' '}
        <a href="/connexion" className="fr-link">
          Connectez-vous
        </a>
      </p>
    </form>
  );
}
