package app.zhangye.local;
import android.content.Context;
import android.util.AtomicFile;
import android.security.keystore.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.zip.*;
import javax.crypto.*;
import javax.crypto.spec.*;

final class Vault {
    private final AtomicFile local;
    private static final String ALIAS="Zhangye-local-v1";
    private static final byte[] HEADER="ZY01".getBytes(StandardCharsets.US_ASCII);
    Vault(Context c){this(c,"vault");}
    private Vault(Context c,String file){local=new AtomicFile(new File(c.getNoBackupFilesDir(),file));}
    static Vault linkPreference(Context c){return new Vault(c,"sheets-link");}
    static Vault accountPreference(Context c){return new Vault(c,"sheets-account");}
    static byte[] read(InputStream stream,int max)throws IOException {
        if(stream==null)throw new IOException();
        try(InputStream in=stream; ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buffer=new byte[16384];int n;
            while((n=in.read(buffer))!=-1){if(out.size()+n>max)throw new IOException();out.write(buffer,0,n);}
            return out.toByteArray();
        }
    }
    static String random(int n){
        String alphabet="23456789ABCDEFGHJKLMNPQRSTUVWXYZ";SecureRandom rnd=new SecureRandom();
        StringBuilder s=new StringBuilder();
        for(int i=0;i<n;i++){if(i>0&&i%5==0)s.append('-');s.append(alphabet.charAt(rnd.nextInt(alphabet.length())));}
        return s.toString();
    }
    private static SecretKey localKey()throws Exception{
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return gen.generateKey();
    }
    synchronized String load()throws Exception{
        if(!local.getBaseFile().exists()&&!new File(local.getBaseFile()+".bak").exists())return "";
        byte[] bytes=local.readFully();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,localKey(),new GCMParameterSpec(128,bytes,0,12));
        byte[] raw=cipher.doFinal(bytes,12,bytes.length-12);
        if(raw.length>1&&raw[0]==31&&raw[1]==(byte)139)raw=read(new GZIPInputStream(new ByteArrayInputStream(raw)),8000000);
        return new String(raw,StandardCharsets.UTF_8);
    }
    synchronized boolean eraseLocal(){
        local.delete();
        File file=local.getBaseFile();
        return !file.exists()&&!new File(file+".bak").exists()&&!new File(file+".new").exists();
    }
    synchronized void save(String data)throws Exception{
        byte[] raw=data.getBytes(StandardCharsets.UTF_8);
        if(raw.length>8000000)throw new IOException();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,localKey());
        ByteArrayOutputStream buf=new ByteArrayOutputStream();
        try(GZIPOutputStream gzip=new GZIPOutputStream(buf)){gzip.write(raw);}
        byte[] enc=cipher.doFinal(buf.toByteArray());
        FileOutputStream stream=local.startWrite();
        try{stream.write(cipher.getIV());stream.write(enc);local.finishWrite(stream);}
        catch(Exception e){local.failWrite(stream);throw e;}
    }
    static byte[] portable(boolean decrypt,byte[] data,String password)throws Exception {
        byte[] salt=new byte[16];
        String normalized=password;
        if(normalized.length()<12||normalized.length()>100)throw new IOException();
        if(decrypt){
            if(data.length<48||!Arrays.equals(HEADER,Arrays.copyOf(data,4)))throw new IOException();
            System.arraycopy(data,4,salt,0,16);
        }else new SecureRandom().nextBytes(salt);
        PBEKeySpec spec=new PBEKeySpec(normalized.toCharArray(),salt,210000,256);
        SecretKey key=new SecretKeySpec(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(),"AES");
        spec.clearPassword();
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        if(decrypt){
            c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,data,20,12));c.updateAAD(HEADER);
            return c.doFinal(data,32,data.length-32);
        }
        c.init(Cipher.ENCRYPT_MODE,key);c.updateAAD(HEADER);
        ByteArrayOutputStream b=new ByteArrayOutputStream();
        b.write(HEADER);b.write(salt);b.write(c.getIV());b.write(c.doFinal(data));return b.toByteArray();
    }
}

