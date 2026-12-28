// Palabras en portugués: valen solo en este archivo.
// cspell:words ainda anúncios apareceu aqui carregar condições conexão confira
// cspell:words conta desative deve envio escolha escreva escreveu estes fazendo
// cspell:words grátis hoje houve idade início mais
// cspell:words mudaram muitas nome nomes opção outra
// cspell:words passou privacidade quer responsável
// cspell:words segurança sendo senha sessão seus sobrenome tenho vazamento
// cspell:words passo verificação voltar você
// cspell:words caractere chegou desenho ficam hífen horário maiúscula minúscula sequências sobram sobrenomes
// cspell:words ocupam também vezes
// cspell:words correto escrever peça poderá restam terminou
import type { Translations } from './es.ts';

export const pt: Translations = {
  register: {
    title: 'Crie sua conta',
    intro: 'Crie sua conta grátis. Leva um minuto.',
    progress: 'Crie sua conta, passo {current} de {total}',
    stepName: 'Nome',
    stepEmail: 'Email',
    stepPassword: 'Senha',
    stepFinish: 'Final',
    nameTitle: 'Como você se chama?',
    emailTitle: 'Qual é o seu email?',
    emailIntro: 'Você entra com ele na sua conta.',
    passwordTitle: 'Crie sua senha',
    finishTitle: 'Último passo',
    next: 'Continuar',
    back: 'Voltar',
    firstNames: 'Nomes',
    lastNames: 'Sobrenomes',
    counter: '{count} de {max}',
    email: 'Email',
    password: 'Senha',
    passwordHint: 'Você também pode usar uma frase de 16 letras ou mais',
    passwordMissing: 'Falta: {rules}',
    passwordReady: 'Senha pronta',
    passwordRuleLength: '8 caracteres',
    passwordRuleLowercase: 'uma minúscula',
    passwordRuleUppercase: 'uma maiúscula',
    passwordRuleDigit: 'um número',
    passwordRuleSymbol: 'um símbolo',
    passwordShow: 'Mostrar senha',
    passwordHide: 'Ocultar senha',
    age: 'Sua idade',
    ageAdult: 'Tenho 18 anos ou mais',
    ageMinor: 'Tenho entre 14 e 18 anos e meu responsável legal me autoriza',
    acceptLegal:
      'Aceito os <terms>Termos e Condições</terms> e a <privacy>Política de Privacidade</privacy>',
    newTab: '(abre em outra aba)',
    keepSession: 'Continuar conectada',
    submit: 'Criar conta',
    submitHint: 'Para criar sua conta, aceite os Termos e a Política de Privacidade.',
    submitting: 'Criando sua conta…',
    haveAccount: 'Já tem conta? <login>Entrar</login>',
    captchaLoading: 'Fazendo uma verificação de segurança…',
    captchaReady: 'Verificação de segurança pronta',
    captchaFailed:
      'Não conseguimos carregar a verificação de segurança. Confira sua conexão ou desative seu bloqueador de anúncios.',
    captchaRetry: 'Tentar de novo',
  },
  errors: {
    firstNamesRequired: 'Escreva seus nomes',
    lastNamesRequired: 'Escreva seus sobrenomes',
    nameDigits: 'O nome não pode ter números. Tire o {characters}',
    nameSymbols: 'O nome não pode ter símbolos. Tire {characters}',
    lastNamesDigits: 'O sobrenome não pode ter números. Tire o {characters}',
    lastNamesSymbols: 'O sobrenome não pode ter símbolos. Tire {characters}',
    nameSeparators: 'O hífen e o apóstrofo ficam entre letras',
    maxLength: 'Você chegou ao máximo de {max} letras',
    emailRequired: 'Escreva seu email',
    emailMissingAt: 'Falta a @ no email',
    emailMissingDomain: 'Confira o final do email: falta algo como .com',
    emailFormat: 'Confira o email: deve ser como nome@email.com',
    ageRequired: 'Escolha uma opção de idade',
    legalRequired: 'Aceite os Termos e a Política de Privacidade',
    passwordRepeated: 'Não repita o mesmo caractere 4 vezes seguidas',
    passwordSequence: 'Evite sequências como 1234 ou abcd',
    passwordTooLong: 'Use 64 caracteres ou menos. Sobram {extra}',
    passwordTooHeavy: 'Acentos e emojis ocupam mais. Sobram {extra}',
    passwordBreached: 'Esta senha apareceu em um vazamento. Escolha outra',
    passwordPersonal: 'Não use seu nome, email, celular nem "katinails" na senha',
    emailTaken: 'Este email já tem uma conta. Quer <login>entrar</login>?',
    fieldRejected: 'Confira este dado',
    formRejected: 'Não conseguimos aceitar os dados. Confira e tente de novo. Código: {requestId}',
    captchaFailed: 'A verificação de segurança não passou. Toque em "Criar conta" outra vez',
    captchaUnavailable:
      'Falta a verificação de segurança. Confira sua conexão, toque em "Tentar de novo" se aparecer e tente outra vez',
    rateLimited: 'Tente de novo em {minutes} min',
    rateLimitedHours: 'Tente de novo em {hours} h',
    rateLimitedReason: 'Houve muitas tentativas seguidas. O que você escreveu continua aqui.',
    requestInProgress:
      'Sua conta ainda está sendo criada. Espere uns segundos e toque em "Criar conta" outra vez',
    requestChanged: 'Seus dados mudaram durante o envio. Toque em "Criar conta" outra vez',
    registerFailed: 'Não conseguimos criar sua conta. Tente de novo. Código: {requestId}',
    registerFailedNoCode: 'Não conseguimos criar sua conta. Tente de novo.',
    passwordsCleared: 'Por segurança apagamos a senha: escreva outra vez.',
    unreachable:
      'Não conseguimos conectar. Confira sua conexão e tente de novo. O que você escreveu continua aqui.',
    sessionFailed:
      'Sua conta já foi criada, mas não conseguimos iniciar sua sessão. Toque em "Criar conta" outra vez para entrar',
    roleMissing:
      'Não conseguimos abrir sua conta. Escreva para nós pelo WhatsApp. Código: {requestId}',
    codeInvalid_one: 'O código não está correto. Resta {count} tentativa',
    codeInvalid_other: 'O código não está correto. Restam {count} tentativas',
    codeUnusable: 'Este código não funciona mais. Peça um novo',
    verifyFailed: 'Não conseguimos verificar seu email. Tente de novo. Código: {requestId}',
    verifyFailedNoCode: 'Não conseguimos verificar seu email. Tente de novo.',
    resendFailed: 'Não conseguimos enviar um código novo. Tente de novo. Código: {requestId}',
    resendFailedNoCode: 'Não conseguimos enviar um código novo. Tente de novo.',
    signedOut: 'Sua sessão terminou. Entre outra vez para verificar seu email',
    localeSaveFailed: 'Não conseguimos salvar seu idioma. Tente de novo. Código: {requestId}',
    localeSaveFailedNoCode: 'Não conseguimos salvar seu idioma. Tente de novo.',
    localeNotSaved: 'Não conseguimos salvar seu idioma.',
  },
  common: {
    offline: 'Sem conexão',
    language: 'Idioma',
    tryAgain: 'Tentar de novo',
    home: 'Katinails, ir para o início',
    pageTitle: '{page} na Katinails',
  },
  brand: {
    label: 'Katinails',
  },
  today: {
    title: 'Hoje',
  },
  verifyEmail: {
    label: 'Verificação do email',
    banner: 'Verifique seu email para reservar e comprar',
    bannerAction: 'Escrever o código',
    title: 'Verifique seu email',
    sentTo: 'Enviamos um código de 6 dígitos para <email>{email}</email>',
    code: 'Código',
    submit: 'Verificar',
    later: 'Mais tarde',
    resend: 'Enviar um código novo',
    resendIn: 'Enviar um código novo em {seconds} s',
    resendWaiting: 'Você poderá pedir um código novo em menos de um minuto',
    resendReady: 'Você já pode pedir um código novo',
    success: 'Pronto, seu email está verificado',
  },
};
