// Palabras en portugués: valen solo en este archivo.
// cspell:words ainda anúncios apareçam apareceu aqui ativação beleza cadastraram carregar condições conexão confira
// cspell:words conta cumprido desative deve envio escolha escreva escreveu espaços estes exemplo fazendo
// cspell:words força fraca grátis houve idade iguais início mais mãos minha minhas minutinhos
// cspell:words mudaram muitas nenhuma nome nomes notificações novidades ocupam opção opcionais outra palavras
// cspell:words passou peça pendente permissões podem privacidade promoções quer quero razoável receber responsável
// cspell:words salão segurança sendo senha senhas sessão seus sobrenome tenho três unhas vazamento
// cspell:words verificação você
import type { Translations } from './es.ts';

export const pt: Translations = {
  register: {
    title: 'Crie sua conta',
    intro: 'É grátis e leva só uns minutinhos.',
    aboutYou: 'Seus dados',
    firstNames: 'Nomes',
    paternalLastName: 'Sobrenome paterno',
    maternalLastName: 'Sobrenome materno',
    lastNameHint: 'Escreva pelo menos um sobrenome',
    phoneCountry: 'País',
    phone: 'Celular',
    phoneHint: 'Por exemplo: {example}',
    email: 'Email',
    password: 'Senha',
    passwordConfirm: 'Repita a senha',
    passwordHint: 'Use uma frase fácil de lembrar, por exemplo três palavras',
    passwordShow: 'Mostrar senha',
    passwordHide: 'Ocultar senha',
    passwordRequirements: 'Requisitos da senha',
    passwordRequirementLength: '8 caracteres ou mais',
    passwordRequirementPersonal: 'Sem seu nome, email, celular nem "katinails"',
    requirementMet: 'cumprido',
    requirementPending: 'pendente',
    strengthNone: 'Força: escreva sua senha',
    strengthWeak: 'Força: fraca. Tente uma frase mais longa',
    strengthFair: 'Força: razoável. Uma frase mais longa é mais segura',
    strengthStrong: 'Força: forte',
    age: 'Sua idade',
    ageAdult: 'Tenho 18 anos ou mais',
    ageMinor: 'Tenho entre 14 e 18 anos e meu responsável legal me autoriza',
    consents: 'Permissões opcionais',
    consentsHint: 'Você decide. Sua conta funciona igual sem marcar nenhuma.',
    consentPhotos: 'Podem publicar fotos das minhas unhas em que apareçam minhas mãos',
    consentPromotions: 'Quero receber promoções e novidades no app e em notificações push',
    consentHealth: 'Podem guardar minhas alergias e condições na minha ficha de beleza',
    finish: 'Para terminar',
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
    summaryTitle: 'Confira estes dados',
    summaryItem: '{field}: {problem}',
    firstNamesRequired: 'Escreva seus nomes',
    nameLetters: 'Só letras e espaços',
    lastNameRequired: 'Escreva pelo menos um sobrenome',
    phoneRequired: 'Escreva seu celular',
    phoneFormat: 'Confira o número: ele deve ter o formato do seu país',
    emailRequired: 'Escreva seu email',
    emailFormat: 'Confira o email: deve ser como nome@email.com',
    ageRequired: 'Escolha uma opção de idade',
    legalRequired: 'Aceite os Termos e a Política de Privacidade',
    passwordTooShort: 'Use 8 caracteres ou mais',
    passwordTooLong: 'Use 64 caracteres ou menos. Acentos e emojis ocupam mais',
    passwordMismatch: 'As senhas não são iguais',
    passwordBreached: 'Esta senha apareceu em um vazamento. Escolha outra',
    passwordPersonal: 'Não use seu nome, email, celular nem "katinails" na senha',
    emailTaken: 'Este email já tem uma conta. Quer <login>entrar</login>?',
    phoneTaken: 'Este celular já tem uma conta. Quer <login>entrar</login>?',
    phoneTakenSalon: 'Se cadastraram você no salão, peça seu link de ativação pelo WhatsApp',
    fieldRejected: 'Confira este dado',
    formRejected: 'Não conseguimos aceitar os dados. Confira e tente de novo. Código: {requestId}',
    captchaFailed: 'A verificação de segurança não passou. Toque em "Criar conta" outra vez',
    captchaUnavailable:
      'Falta a verificação de segurança. Confira sua conexão, toque em "Tentar de novo" se aparecer e tente outra vez',
    rateLimited: 'Tente de novo em {minutes} min',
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
  },
  common: {
    offline: 'Sem conexão',
    language: 'Idioma',
    home: 'Katinails, ir para o início',
    pageTitle: '{page} na Katinails',
  },
  verifyEmail: {
    label: 'Verificação do email',
    title: 'Verifique seu email',
    body: 'Falta verificar {email} para você poder reservar e comprar.',
  },
};
